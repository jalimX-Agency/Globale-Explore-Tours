<?php

namespace Tests\Feature;

use App\Enums\QuoteStatus;
use App\Enums\RequestStage;
use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Quote;
use App\Models\Traveler;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use App\Services\ReferenceGenerator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TripFileTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-24 10:00:00');
    }

    private function actAs(Role $role = Role::Direction, string $email = 'laura@get.fr'): User
    {
        $user = User::create(['name' => explode('@', $email)[0], 'email' => $email, 'password' => 'secret-pass-123', 'role' => $role])->fresh();
        Sanctum::actingAs($user);

        return $user;
    }

    /** Un devis accepté de 3 000 € pour deux, départ le 14 mars : acompte 990 €, solde avant le 2 février. */
    private function sold(array $quote = [], string $last = 'Lemoine'): TripFile
    {
        $c = Contact::create(['first_name' => 'Claire', 'last_name' => $last, 'email' => strtolower($last).'@example.test', 'phone' => '+3363998'.random_int(1000, 9999), 'nationality' => 'Française']);
        $r = TravelRequest::create(['contact_id' => $c->id, 'destination' => 'Maroc', 'stage' => 'en_discussion']);
        $q = Quote::create($quote + ['travel_request_id' => $r->id, 'subject' => 'Séjour', 'destination' => 'Maroc', 'departure_on' => '2027-03-14', 'return_on' => '2027-03-21', 'travelers_count' => 2, 'total_cents' => 300000]);
        $q->lines()->create(['label' => 'Séjour', 'quantity' => 1, 'unit_price_cents' => $q->total_cents]);
        $q->markSent();

        return $q->fresh()->accept();
    }

    private function complete(TripFile $f, array $extra = []): void
    {
        foreach ($f->travelers()->get() as $i => $t) {
            $this->patchJson("/api/trip-files/{$f->id}/travelers/{$t->id}", $extra + ['first_name' => 'P'.$i, 'last_name' => 'N', 'birth_date' => '1985-05-05'])->assertOk();
        }
    }

    private function pay(TripFile $f, int $cents, string $on = '2026-12-24')
    {
        return $this->postJson("/api/trip-files/{$f->id}/payments", ['amount_cents' => $cents, 'received_on' => $on, 'method' => 'virement']);
    }

    private function labels(TripFile $f): array
    {
        return array_column($this->getJson("/api/trip-files/{$f->id}")->json('history'), 'label');
    }

    public function test_an_accepted_quote_opens_a_file_with_one_seat_per_traveler(): void
    {
        $this->actAs();
        $f = $this->sold();

        $this->getJson("/api/trip-files/{$f->id}")->assertOk()
            ->assertJson(['status' => 'en_attente', 'deposit_cents' => 99000, 'balance_due_on' => '2027-02-02', 'travelers_count' => 2, 'travelers_done' => 0,
                'owner' => ['name' => 'laura'], 'quote' => ['reference' => $f->reference],
                'todo' => ['code' => 'deposit', 'amount_cents' => 99000, 'missing' => 2, 'all_now' => false]])
            ->assertJsonPath('travelers.0.first_name', 'Claire')->assertJsonPath('travelers.0.nationality', 'Française')
            ->assertJsonPath('travelers.1.first_name', null)
            ->assertJsonPath('history.0.label', 'Dossier créé, devis accepté');
        $this->getJson("/api/contacts/{$f->contact_id}")->assertJsonPath('trip_files.0.id', $f->id)->assertJsonPath('trip_files.0.quote_id', $f->quote_id);
    }

    public function test_the_state_follows_travelers_and_payments_in_any_order(): void
    {
        $this->actAs();
        $f = $this->sold();

        // L'argent d'abord : enregistré, mais pas confirmé sans les noms (RG20).
        $this->pay($f, 99000)->assertOk()->assertJson(['status' => 'en_attente', 'paid_cents' => 99000, 'todo' => ['code' => 'travelers', 'missing' => 2]]);
        $this->complete($f);
        $this->getJson("/api/trip-files/{$f->id}")->assertJson(['status' => 'confirme', 'todo' => ['code' => 'balance', 'tone' => 'quiet', 'amount_cents' => 201000, 'date' => '2027-02-02']]);
        $id = $this->pay($f, 201000)->assertJson(['status' => 'solde', 'todo' => ['code' => 'ready']])->json('payments.1.id');

        // Un montant mal tapé se corrige, et l'état revient de lui-même.
        $this->putJson("/api/trip-files/{$f->id}/payments/$id", ['amount_cents' => 20100, 'received_on' => '2026-12-23', 'method' => 'carte', 'note' => 'CB'])->assertOk()
            ->assertJson(['status' => 'confirme', 'paid_cents' => 119100]);
        $this->deleteJson("/api/trip-files/{$f->id}/payments/$id")->assertJson(['paid_cents' => 99000]);

        $this->assertSame(1, count(array_keys($this->labels($f), 'Dossier soldé')));
        $this->assertContains("Paiement reçu : 990\u{A0}€", $this->labels($f));
        $fiche = $this->getJson("/api/contacts/{$f->contact_id}")->json();
        $this->assertContains('Dossier soldé', array_column($fiche['history'], 'label'));
    }

    public function test_payment_rules(): void
    {
        $this->actAs();
        [$f, $other] = [$this->sold(), $this->sold([], 'Girard')];
        $this->pay($f, 0)->assertStatus(422);
        $this->pay($f, 100, '2026-12-25')->assertStatus(422)->assertJsonPath('errors.received_on.0', 'Choisissez une date passée ou aujourd\'hui.');
        $id = $this->pay($f, 100)->json('payments.0.id');
        $this->deleteJson("/api/trip-files/{$other->id}/payments/$id")->assertNotFound();
        $this->putJson("/api/trip-files/{$other->id}/payments/$id", ['amount_cents' => 5, 'received_on' => '2026-12-24', 'method' => 'virement'])->assertNotFound();
    }

    public function test_everything_is_due_at_once_when_the_trip_is_close(): void
    {
        $this->actAs();
        $f = $this->sold(['departure_on' => '2027-01-20', 'return_on' => '2027-01-27']);
        $this->getJson("/api/trip-files/{$f->id}")->assertJson(['deposit_cents' => 300000, 'balance_due_on' => null, 'todo' => ['code' => 'deposit', 'amount_cents' => 300000, 'all_now' => true]]);
    }

    public function test_a_late_balance_comes_before_a_short_passport(): void
    {
        $this->actAs();
        $f = $this->sold();
        $this->complete($f, ['passport_expires_on' => '2027-09-20']); // un jour trop court
        $this->pay($f, 99000)->assertJson(['todo' => ['code' => 'passport', 'expiring' => 2, 'date' => '2027-09-20']]);
        $this->travelTo('2027-02-02 12:00:00');
        $this->getJson("/api/trip-files/{$f->id}")->assertJsonPath('todo.code', 'passport'); // le jour même n'est pas en retard
        $this->travelTo('2027-02-03 12:00:00');
        $this->getJson("/api/trip-files/{$f->id}")->assertJson(['todo' => ['code' => 'balance_late', 'tone' => 'late', 'expiring' => 2]]);
    }

    public function test_the_calendar_finishes_paid_trips_and_erases_old_passports(): void
    {
        $this->actAs();
        [$f, $ghost] = [$this->sold(), $this->sold([], 'Fantome')];
        $this->complete($f, ['passport_number' => '19AF40122', 'passport_expires_on' => '2035-01-01']);
        $this->pay($f, 99000);

        $this->travelTo('2027-03-21 20:00:00');
        $this->assertSame(0, $this->getJson('/api/trip-files?filter=termine')->json('meta.total'));
        $this->travelTo('2027-03-22 08:00:00');
        $this->getJson('/api/trip-files?filter=termine')->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.todo.code', 'unpaid');
        $this->assertSame('termine', $f->fresh()->status->value);
        // Rien payé : le CRM ne prétend pas que le voyage a eu lieu, il le signale.
        $this->getJson("/api/trip-files/{$ghost->id}")->assertJson(['status' => 'en_attente', 'todo' => ['code' => 'past', 'tone' => 'late']]);

        $this->travelTo('2027-09-21 08:00:00');
        $this->getJson('/api/trip-files');
        $this->assertNotNull($f->travelers()->first()->passport_number);
        $this->travelTo('2027-09-22 08:00:00');
        $this->getJson('/api/trip-files');
        $t = $f->travelers()->first();
        $this->assertSame([null, null, 'P0'], [$t->passport_number, $t->passport_expires_on, $t->first_name]);
        $this->assertSame(1, ActivityLog::where('action', 'trip.passports_purged')->count());
    }

    public function test_signing_in_also_does_the_upkeep(): void
    {
        $this->actAs();
        $f = $this->sold();
        $this->pay($f, 100);
        $this->travelTo('2027-04-01');
        $t = $this->postJson('/api/auth/login', ['email' => 'laura@get.fr', 'password' => 'secret-pass-123'])->assertOk()->json('ticket');
        $t = $this->postJson('/api/auth/later', ['ticket' => $t])->assertOk()->json('ticket');
        $this->postJson('/api/auth/session', ['ticket' => $t])->assertOk();
        $this->assertSame('termine', $f->fresh()->status->value);
    }

    public function test_the_passport_number_shows_only_on_request_and_leaves_a_trace(): void
    {
        $this->actAs();
        $f = $this->sold();
        $t = $f->travelers()->first();
        $res = $this->patchJson("/api/trip-files/{$f->id}/travelers/{$t->id}", ['passport_number' => '19AF40122'])->assertOk()->assertJsonPath('travelers.0.passport_hint', '22');
        $this->assertStringNotContainsString('19AF40122', $res->getContent());
        $this->postJson("/api/trip-files/{$f->id}/travelers/{$t->id}/passport")->assertOk()->assertExactJson(['number' => '19AF40122']);
        $this->assertContains('Passeport affiché : Claire Lemoine', $this->labels($f));
        $this->assertSame(0, ActivityLog::query()->get()->filter(fn ($l) => str_contains(json_encode([$l->before, $l->after]), '19AF40122'))->count());

        // Changer un autre champ ne touche pas au passeport.
        $this->patchJson("/api/trip-files/{$f->id}/travelers/{$t->id}", ['birth_date' => '2030-01-01'])->assertStatus(422)->assertJsonPath('errors.birth_date.0', 'Vérifiez la date de naissance.');
        $this->patchJson("/api/trip-files/{$f->id}/travelers/{$t->id}", ['birth_date' => '1980-01-01']);
        $this->assertSame('19AF40122', $t->fresh()->passport_number);
    }

    public function test_a_removed_traveler_comes_back_whole(): void
    {
        $this->actAs();
        [$f, $other] = [$this->sold(), $this->sold([], 'Girard')];
        $this->complete($f, ['passport_number' => 'AB99', 'special_needs' => 'Allergie']);
        $t = $f->travelers()->get()[1];
        $undo = $this->deleteJson("/api/trip-files/{$f->id}/travelers/{$t->id}")->assertOk()->assertJsonCount(1, 'travelers')->json('restore');
        $this->assertStringNotContainsString('AB99', base64_decode($undo));
        $this->deleteJson("/api/trip-files/{$f->id}/travelers/{$f->travelers()->first()->id}")->assertStatus(422); // jamais zéro voyageur

        $this->postJson("/api/trip-files/{$other->id}/travelers", ['restore' => $undo])->assertStatus(422);
        $this->postJson("/api/trip-files/{$f->id}/travelers", ['restore' => 'nimporte'])->assertStatus(422);
        $this->postJson("/api/trip-files/{$f->id}/travelers", ['restore' => $undo])->assertOk()->assertJsonCount(2, 'travelers');
        $back = $f->travelers()->get()->last();
        $this->assertSame(['P1', 'AB99', 'Allergie'], [$back->first_name, $back->passport_number, $back->special_needs]);

        $this->postJson("/api/trip-files/{$f->id}/travelers")->assertOk()->assertJson(['travelers_count' => 3, 'travelers_done' => 2, 'total_cents' => 300000]);
    }

    public function test_changing_the_trip_leaves_the_quote_alone_and_keeps_the_old_values(): void
    {
        $this->actAs();
        $f = $this->sold();
        $body = ['destination' => 'Maroc et Sahara', 'departure_on' => '2027-04-14', 'return_on' => '2027-04-21', 'total_cents' => 320000];
        $this->putJson("/api/trip-files/{$f->id}", ['return_on' => '2027-04-01'] + $body)->assertStatus(422);
        $this->putJson("/api/trip-files/{$f->id}", $body)->assertOk()->assertJson(['deposit_cents' => 105600, 'balance_due_on' => '2027-03-05']);
        $this->assertSame(300000, $f->quote->fresh()->total_cents);
        $this->assertStringContainsString("Prix : 3\u{202F}000\u{A0}€ → 3\u{202F}200\u{A0}€ · Dates : 14/03/2027 au 21/03/2027 → 14/04/2027", $this->labels($f)[0]);
        $this->putJson("/api/trip-files/{$f->id}", $body);
        $this->assertCount(2, $this->labels($f)); // rien changé, rien noté
    }

    public function test_cancelling_refunding_and_taking_the_trip_back(): void
    {
        $this->actAs();
        $f = $this->sold();
        $this->complete($f);
        $this->pay($f, 99000);
        $url = "/api/trip-files/{$f->id}";
        $this->getJson($url)->assertJson(['terms' => ['days' => 80, 'percent' => null, 'fee_cents' => 15000]]);

        $this->postJson("$url/cancel", ['by' => 'client', 'reason' => 'Santé', 'refund_cents' => 99001])->assertStatus(422)->assertJson(['message' => "Le client a payé 990\u{A0}€, pas plus."]);
        $this->postJson("$url/cancel", ['by' => 'client', 'refund_cents' => 0])->assertStatus(422);
        $this->postJson("$url/cancel", ['by' => 'client', 'reason' => 'Santé', 'refund_cents' => 84000])->assertOk()
            ->assertJson(['status' => 'annule', 'todo' => ['code' => 'refund', 'amount_cents' => 84000], 'cancel' => ['reason' => 'Santé']]);
        $this->pay($f, 100)->assertStatus(422); // figé

        $this->postJson("$url/resume")->assertOk()->assertJson(['status' => 'confirme', 'cancel' => null, 'paid_cents' => 99000]);
        $this->postJson("$url/cancel", ['by' => 'agence', 'reason' => 'Vol supprimé', 'refund_cents' => 99000])->assertOk();
        $this->postJson("$url/refund", ['done' => true])->assertOk()->assertJson(['todo' => ['code' => 'cancelled', 'tone' => 'quiet']]);
        $this->postJson("$url/resume")->assertStatus(422);
        $this->postJson("$url/refund", ['done' => false])->assertJsonPath('todo.code', 'refund');
    }

    public function test_cancellation_fees_follow_the_terms_of_sale(): void
    {
        $f = new TripFile(['total_cents' => 100000]);
        foreach ([31 => 15000, 30 => 50000, 21 => 50000, 20 => 70000, 8 => 70000, 7 => 75000, 2 => 75000, 1 => 100000, 0 => 100000] as $days => $fee) {
            $f->departure_on = today()->addDays($days);
            $this->assertSame($fee, $f->cancellationTerms()['fee_cents'], "$days jours");
        }
    }

    public function test_the_list_filters_counts_and_finds_by_any_word(): void
    {
        $this->actAs();
        $late = $this->sold();
        $this->sold(['departure_on' => '2027-02-20', 'return_on' => '2027-02-25', 'destination' => 'Sénégal, Saint-Louis'], 'Girard');
        $this->complete($late);
        $this->pay($late, 99000);
        $this->patchJson("/api/trip-files/{$late->id}/travelers/{$late->travelers()->get()[1]->id}", ['first_name' => 'Leïla', 'last_name' => 'Benali']);

        $res = $this->getJson('/api/trip-files')->assertOk();
        $this->assertSame(['encours' => 2, 'traiter' => 1, 'termine' => 0, 'annule' => 0, 'tous' => 2], $res->json('meta.counts'));
        $this->assertSame(['Claire Girard', 'Claire Lemoine'], array_column($res->json('data'), 'contact_name')); // le prochain départ d'abord
        $found = fn (string $q) => array_column($this->getJson('/api/trip-files?filter=tous&q='.urlencode($q))->json('data'), 'contact_name');
        $this->assertSame(['Claire Lemoine'], $found('leila'));
        $this->assertSame(['Claire Girard'], $found('girard senegal'));
        $this->assertSame(['Claire Lemoine'], $found($late->reference));
        $this->assertSame(['Claire Lemoine'], $found('0'.substr($late->contact->phone, 3)));
        $this->assertSame([], $found('girard maroc'));
        $this->assertSame([], $found('%'));
    }

    public function test_a_file_without_a_quote_and_its_reference(): void
    {
        $this->actAs();
        $trip = ['destination' => 'Kenya', 'departure_on' => '2027-05-01', 'return_on' => '2027-05-09', 'total_cents' => 500000, 'travelers_count' => 3];
        $this->postJson('/api/trip-files', $trip + ['last_name' => 'Morel'])->assertStatus(422); // aucun moyen de la joindre
        $this->postJson('/api/trip-files', ['destination' => ''] + $trip + ['last_name' => 'Morel', 'email' => 'm@example.test'])->assertStatus(422);
        $this->assertSame(0, Contact::count());

        $f = $this->postJson('/api/trip-files', $trip + ['first_name' => 'Julie', 'last_name' => 'Morel', 'email' => 'm@example.test'])->assertCreated()
            ->assertJson(['reference' => 'GE-20261224-0001', 'quote' => null, 'travelers_count' => 3, 'deposit_cents' => 165000])->json();
        $this->assertSame('Dossier créé sans devis', $f['history'][0]['label']);
        $this->postJson('/api/trip-files', $trip + ['last_name' => 'Morel', 'email' => 'm@example.test'])->assertStatus(409);
        $this->assertSame('GE-20261224-0002', ReferenceGenerator::next()); // un devis ne prend jamais le numéro d'un dossier

        // Vendu à partir d'une demande : elle est gagnée ; le dossier supprimé la rouvre, et son numéro ne ressert pas.
        $r = TravelRequest::create(['contact_id' => $f['contact']['id'], 'destination' => 'Kenya', 'stage' => 'a_contacter']);
        $id = $this->postJson('/api/trip-files', $trip + ['contact_id' => $f['contact']['id'], 'request_id' => $r->id])->assertCreated()->json('id');
        $this->assertSame(RequestStage::Won, $r->fresh()->stage);
        $this->postJson('/api/trip-files/bulk', ['ids' => [$id], 'action' => 'delete'])->assertExactJson(['done' => 1, 'kept' => []]);
        $this->assertSame(RequestStage::InDiscussion, $r->fresh()->stage);
        $this->assertSame('GE-20261224-0003', ReferenceGenerator::next());
    }

    public function test_deleting_a_file_puts_its_quote_back_and_keeps_paid_ones(): void
    {
        $this->actAs();
        [$f, $paid] = [$this->sold(), $this->sold([], 'Girard')];
        $this->pay($paid, 100);
        $this->postJson('/api/trip-files/bulk', ['ids' => [$f->id, $paid->id], 'action' => 'delete'])->assertExactJson(['done' => 1, 'kept' => ['Claire Girard']]);

        $q = $f->quote->fresh();
        $this->assertSame([QuoteStatus::Sent, null, RequestStage::QuoteSent], [$q->status, $q->closed_at, $q->travelRequest->stage]);
        $this->assertSame(2, Traveler::count());
        // Le client accepte pour de bon : le même devis redonne un dossier.
        $this->postJson("/api/quotes/{$q->id}/accept")->assertOk();
        $this->assertSame(2, TripFile::count());
    }

    public function test_an_apporteur_works_on_their_own_files_only(): void
    {
        $this->actAs();
        [$f, $other] = [$this->sold(), $this->sold([], 'Girard')];
        $laura = User::first();
        $user = $this->actAs(Role::Apporteur, 'anais@get.fr');
        $f->update(['apporteur_id' => Apporteur::create(['user_id' => $user->id, 'name' => 'Anaïs'])->id]);
        Sanctum::actingAs($user->fresh());

        $this->getJson('/api/trip-files')->assertJsonPath('meta.total', 1)->assertJsonPath('meta.people', []);
        $this->getJson("/api/trip-files/{$other->id}")->assertForbidden();
        $this->pay($other, 100)->assertForbidden();
        $this->postJson("/api/trip-files/{$other->id}/travelers/{$other->travelers()->first()->id}/passport")->assertForbidden();
        $trip = ['destination' => 'Kenya', 'departure_on' => '2027-06-01', 'return_on' => '2027-06-10', 'total_cents' => $f->total_cents];
        $this->putJson("/api/trip-files/{$other->id}", $trip)->assertForbidden();
        $this->putJson("/api/trip-files/{$f->id}", $trip)->assertOk();
        $this->putJson("/api/trip-files/{$f->id}", ['total_cents' => 100] + $trip)->assertStatus(422); // un prix baissé rendrait la commission due
        $this->assertSame($trip['total_cents'], $f->fresh()->total_cents);
        $this->pay($f, 100)->assertForbidden(); // réservé à la direction : voir ApporteurTest
        foreach ([['action' => 'delete'], ['action' => 'assign', 'owner_id' => $laura->id]] as $body) {
            $this->postJson('/api/trip-files/bulk', ['ids' => [$f->id]] + $body)->assertForbidden();
        }
    }

    public function test_assigning_a_selection(): void
    {
        $this->actAs();
        $f = $this->sold();
        $mourad = $this->actAs(Role::Direction, 'mourad@get.fr');
        $this->postJson('/api/trip-files/bulk', ['ids' => [$f->id], 'action' => 'assign'])->assertStatus(422);
        $this->postJson('/api/trip-files/bulk', ['ids' => [$f->id], 'action' => 'assign', 'owner_id' => $mourad->id])->assertExactJson(['done' => 1, 'kept' => []]);
        $this->assertContains('Dossier confié à mourad', $this->labels($f));
    }
}
