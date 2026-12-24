<?php

namespace Tests\Feature;

use App\Enums\QuoteStatus;
use App\Enums\RequestStage;
use App\Enums\Role;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Quote;
use App\Models\TravelRequest;
use App\Models\Traveler;
use App\Models\TripFile;
use App\Models\User;
use App\Services\CommissionCalculator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class CrmRulesTest extends TestCase
{
    use RefreshDatabase;

    private function user(Role $role, string $email): User
    {
        return User::create(['name' => $email, 'email' => $email, 'password' => 'x-secret-12345', 'role' => $role]);
    }

    private function apporteur(string $email): array
    {
        $u = $this->user(Role::Apporteur, $email);
        $a = Apporteur::create(['user_id' => $u->id, 'name' => $email]);

        return [$u->fresh(), $a];
    }

    public function test_apporteur_sees_only_own_contacts_and_cannot_delete(): void
    {
        [$anais, $a1] = $this->apporteur('anais@x.fr');
        [, $a2] = $this->apporteur('marjorie@x.fr');
        $admin = $this->user(Role::Direction, 'mourad@x.fr');

        $mine = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr', 'apporteur_id' => $a1->id]);
        $other = Contact::create(['last_name' => 'B', 'email' => 'b@b.fr', 'apporteur_id' => $a2->id]);
        Contact::create(['last_name' => 'C', 'email' => 'c@c.fr']);

        $this->assertSame([$mine->id], Contact::visibleTo($anais)->pluck('id')->all());
        $this->assertCount(3, Contact::visibleTo($admin)->get());

        $this->assertTrue($anais->can('view', $mine));
        $this->assertFalse($anais->can('view', $other));
        $this->assertFalse($anais->can('update', $other));
        $this->assertFalse($anais->can('delete', $mine));
        $this->assertTrue($admin->can('delete', $mine));
    }

    public function test_inactive_user_has_no_access(): void
    {
        $u = $this->user(Role::Direction, 'off@x.fr');
        $u->update(['active' => false]);
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr']);

        $this->assertFalse($u->fresh()->can('view', $c));
    }

    public function test_contact_needs_email_or_phone_and_duplicates_are_detected(): void
    {
        $this->expectNotToPerformAssertions();
        try {
            Contact::create(['last_name' => 'Vide']);
            $this->fail('RG1 non appliquée');
        } catch (\InvalidArgumentException) {
        }
    }

    public function test_duplicate_detection_on_normalized_email_and_phone(): void
    {
        $c = Contact::create(['last_name' => 'Dupont', 'email' => ' Jean@Mail.FR ', 'phone' => '06 12 34 56 78']);

        $this->assertSame('jean@mail.fr', $c->email_normalized);
        $this->assertSame('+33612345678', $c->phone_e164);
        $this->assertSame($c->id, Contact::findDuplicate('JEAN@mail.fr', null)?->id);
        $this->assertSame($c->id, Contact::findDuplicate(null, '+33 6 12 34 56 78')?->id);
        $this->assertNull(Contact::findDuplicate('autre@mail.fr', '+33700000000'));
        $this->assertNull(Contact::findDuplicate('jean@mail.fr', null, $c->id));
    }

    public function test_pipeline_transitions_and_lost_reason(): void
    {
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr']);
        $r = TravelRequest::create(['contact_id' => $c->id]);

        $this->assertSame(RequestStage::New, $r->fresh()->stage);
        $r->moveTo(RequestStage::ToContact);

        $this->expectException(\DomainException::class);
        $r->moveTo(RequestStage::Won); // saut interdit
    }

    public function test_lost_requires_reason(): void
    {
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr']);
        $r = TravelRequest::create(['contact_id' => $c->id]);

        $this->expectException(\DomainException::class);
        $r->moveTo(RequestStage::Lost);
    }

    public function test_active_request_without_follow_up_is_flagged(): void
    {
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr']);
        $late = TravelRequest::create(['contact_id' => $c->id]);
        TravelRequest::create(['contact_id' => $c->id, 'next_follow_up_at' => now()->addDay()]);

        $this->assertSame([$late->id], TravelRequest::missingFollowUp()->pluck('id')->all());
    }

    public function test_quote_reference_sequence_default_validity_and_versioning(): void
    {
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr']);
        $r = TravelRequest::create(['contact_id' => $c->id]);

        $q1 = Quote::create(['travel_request_id' => $r->id, 'subject' => 'Maroc']);
        $q2 = Quote::create(['travel_request_id' => $r->id, 'subject' => 'Egypte']);

        $this->assertMatchesRegularExpression('/^GE-\d{8}-0001$/', $q1->reference);
        $this->assertMatchesRegularExpression('/^GE-\d{8}-0002$/', $q2->reference);
        $this->assertSame(now()->addDays(7)->toDateString(), $q1->valid_until->toDateString());

        $q1->lines()->create(['label' => 'Circuit', 'quantity' => 2, 'unit_price_cents' => 50000]);
        $q1->recalculateTotal();
        $this->assertSame(100000, $q1->fresh()->total_cents);

        $q1->update(['status' => QuoteStatus::Sent]);

        $v2 = $q1->fresh()->newVersion();
        $this->assertSame(2, $v2->version);
        $this->assertSame($q1->reference, $v2->reference);
        $this->assertSame(QuoteStatus::Draft, $v2->status);
        $this->assertSame(100000, $v2->total_cents);

        $this->expectException(\DomainException::class);
        $q1->fresh()->update(['subject' => 'Modifié après envoi']);
    }

    public function test_quote_reference_cannot_change(): void
    {
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr']);
        $r = TravelRequest::create(['contact_id' => $c->id]);
        $q = Quote::create(['travel_request_id' => $r->id, 'subject' => 'Maroc']);

        $this->expectException(\DomainException::class);
        $q->update(['reference' => 'GE-20990101-0001']);
    }

    public function test_commission_is_ten_percent_of_sale_price_in_cents(): void
    {
        [, $a] = $this->apporteur('anais@x.fr');

        $this->assertSame(25000, CommissionCalculator::forTotal(250000, $a));
        $this->assertSame(13, CommissionCalculator::forTotal(125, $a)); // 12,5 → arrondi à 13
        $this->assertSame(0, CommissionCalculator::forTotal(250000, null));
        $this->assertSame(0, CommissionCalculator::forTotal(0, $a));

        $a->update(['active' => false]);
        $this->assertSame(0, CommissionCalculator::forTotal(250000, $a->fresh()));
    }

    public function test_trip_file_from_quote_and_confirmation_rules(): void
    {
        [, $a] = $this->apporteur('anais@x.fr');
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr', 'apporteur_id' => $a->id]);
        $r = TravelRequest::create(['contact_id' => $c->id, 'apporteur_id' => $a->id]);
        $q = Quote::create(['travel_request_id' => $r->id, 'subject' => 'Maroc', 'total_cents' => 200000]);

        $file = TripFile::fromAcceptedQuote($q);

        $this->assertSame($q->reference, $file->reference);
        $this->assertSame($a->id, $file->apporteur_id);
        $this->assertSame(20000, $file->commissionCents());

        // RG20 : payé sans les noms, le dossier attend.
        $file->payments()->create(['amount_cents' => 66000, 'received_on' => today(), 'method' => 'virement']);
        $file->sync();
        $this->assertSame('en_attente', $file->fresh()->status->value);

        $file->travelers()->first()->update(['first_name' => 'Jean', 'last_name' => 'Dupont', 'birth_date' => '1980-01-01']);
        $file->sync();

        $this->assertSame('confirme', $file->fresh()->status->value);
        $this->assertSame(134000, $file->fresh()->balanceCents());
    }

    public function test_passport_is_encrypted_at_rest_and_hidden_in_json(): void
    {
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr']);
        $f = TripFile::create(['reference' => 'GE-20260101-0001', 'contact_id' => $c->id]);
        $t = Traveler::create([
            'trip_file_id' => $f->id, 'first_name' => 'Jean', 'last_name' => 'Dupont',
            'birth_date' => '1980-01-01', 'passport_number' => 'AB1234567', 'passport_expires_on' => '2027-01-01',
        ]);

        $raw = DB::table('travelers')->where('id', $t->id)->value('passport_number');
        $this->assertStringNotContainsString('AB1234567', $raw);
        $this->assertSame('AB1234567', $t->fresh()->passport_number);
        $this->assertArrayNotHasKey('passport_number', $t->fresh()->toArray());

        // RG13 : expire moins de 6 mois après le retour
        $this->assertTrue($t->passportExpiresSoon(new \DateTime('2026-09-01')));
        $this->assertFalse($t->passportExpiresSoon(new \DateTime('2026-03-01')));
    }
}
