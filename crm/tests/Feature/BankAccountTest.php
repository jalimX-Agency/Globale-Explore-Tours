<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Exchange;
use App\Models\Quote;
use App\Models\Setting;
use App\Models\TravelRequest;
use App\Models\User;
use App\Services\BankAccount;
use App\Services\QuotePdf;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BankAccountTest extends TestCase
{
    use RefreshDatabase;

    // IBAN d'exemple publiés, aucun compte réel.
    private const A = 'FR7630006000011234567890189';

    private const B = 'FR1420041010050500013M02606';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-26 10:00:00');
        config(['agency.iban' => null, 'agency.bic' => null]);
    }

    private function actAs(Role $role = Role::Direction): User
    {
        $user = User::firstOrCreate(['email' => $role->value.'@get.fr'], ['name' => 'Laura', 'password' => 'secret-pass-123', 'role' => $role])->fresh();
        Sanctum::actingAs($user);

        return $user;
    }

    private function change(string $iban, array $with = [])
    {
        return $this->putJson('/api/bank-account', $with + ['iban' => $iban, 'bic' => 'AGRIFRPP', 'holder' => 'Globale Explore Tours', 'bank' => null, 'password' => 'secret-pass-123']);
    }

    private function sentQuote(string $name): Quote
    {
        $c = Contact::create(['first_name' => 'Claire', 'last_name' => $name, 'email' => "$name@example.test"]);
        $r = TravelRequest::create(['contact_id' => $c->id, 'destination' => 'Maroc', 'stage' => 'en_discussion']);
        $q = Quote::create(['travel_request_id' => $r->id, 'subject' => 'Séjour', 'destination' => 'Maroc', 'departure_on' => '2027-05-14', 'return_on' => '2027-05-21', 'travelers_count' => 1]);
        $q->lines()->create(['label' => 'Séjour', 'quantity' => 1, 'unit_price_cents' => 300000]);
        $q->recalculateTotal();
        $q->fresh()->markSent();

        return $q->fresh();
    }

    private function waiting(): array
    {
        return collect($this->getJson('/api/bank-account')->assertOk()->json('holders_of_old'))->whereNull('told_at')->pluck('name')->sort()->values()->all();
    }

    public function test_the_account_is_checked_encrypted_and_logged_without_its_number(): void
    {
        $this->actAs();
        $this->getJson('/api/bank-account')->assertOk()->assertJsonPath('account', null)->assertJsonPath('default_holder', 'Globale Explore Tours');

        $this->change('FR7630006000011234567890188')->assertStatus(422)->assertJsonValidationErrors('iban');
        $this->change('FR76300060000112345678901')->assertStatus(422)->assertJsonValidationErrors('iban');
        $this->change('')->assertStatus(422)->assertJsonValidationErrors('iban');
        $this->change(self::A, ['bic' => 'NON'])->assertStatus(422)->assertJsonValidationErrors('bic');
        $this->assertNull(BankAccount::current());

        $this->change('fr76 3000 6000 0112 3456 7890 189')->assertOk()
            ->assertJsonPath('account.iban', self::A)->assertJsonPath('account.updated_by', 'Laura')
            ->assertJsonPath('alert.old', null)->assertJsonPath('alert.new', '0189')->assertJsonPath('alert.to', ['direction@get.fr']);

        $this->assertStringNotContainsString('0189', Setting::read(BankAccount::SETTING));
        $log = ActivityLog::where('action', 'bank_account.updated')->sole();
        $this->assertSame('…0189', $log->after['iban']);
        $this->assertStringNotContainsString(self::A, json_encode($log->toArray()));

        // Rien n'a changé : ni journal, ni alerte.
        $this->change(self::A)->assertOk()->assertJsonPath('alert', null);
        $this->assertSame(1, ActivityLog::where('action', 'bank_account.updated')->count());
    }

    public function test_the_password_is_required_and_cannot_be_guessed(): void
    {
        $this->actAs();
        foreach (range(1, 5) as $_) {
            $this->change(self::A, ['password' => 'faux'])->assertStatus(422)->assertJsonValidationErrors('password');
        }
        $this->change(self::A)->assertStatus(429);
        $this->assertNull(BankAccount::current());
        $this->travel(16)->minutes();
        $this->change(self::A)->assertOk();
    }

    public function test_only_administrators_see_or_change_it(): void
    {
        $user = $this->actAs(Role::Apporteur);
        Apporteur::create(['name' => 'Anaïs', 'user_id' => $user->id]);
        $contact = Contact::create(['last_name' => 'X', 'email' => 'x@example.test']);
        $this->getJson('/api/bank-account')->assertForbidden();
        $this->change(self::A)->assertForbidden();
        $this->postJson("/api/bank-account/told/{$contact->id}")->assertForbidden();
        $this->actAs(Role::TechAdmin);
        $this->change(self::A)->assertOk();
    }

    public function test_railway_variables_serve_until_the_page_is_used(): void
    {
        config(['agency.iban' => 'FR76 3000 6000 0112 3456 7890 189', 'agency.bic' => 'AGRIFRPP']);
        $this->actAs();
        $this->getJson('/api/bank-account')->assertJsonPath('account.iban', self::A)->assertJsonPath('account.updated_at', null);
        $q = $this->sentQuote('Lemoine');
        $this->getJson("/api/quotes/{$q->id}")->assertJsonPath('has_bank_details', true);
        $this->travel(1)->hours();
        $this->change(self::B)->assertOk();
        $this->assertSame(self::B, BankAccount::current()['iban']);
        $this->assertSame(['Claire Lemoine'], $this->waiting());
    }

    public function test_an_unreadable_account_never_falls_back_to_an_older_one(): void
    {
        config(['agency.iban' => self::B]);
        Setting::create(['key' => BankAccount::SETTING, 'value' => 'illisible']);
        $this->assertNull(BankAccount::current());
    }

    public function test_the_quote_and_the_payment_emails_show_it(): void
    {
        $this->actAs();
        $q = $this->sentQuote('Lemoine');
        $this->assertStringStartsWith('%PDF', QuotePdf::render($q));
        $trip = $q->accept();
        $contact = $trip->contact_id;
        $url = "/api/contacts/$contact/compose?trip_file_id={$trip->id}";
        $text = fn (string $l = 'fr') => collect($this->getJson($url)->assertOk()->json('templates'))->firstWhere('key', 'acompte')['texts'][$l]['message'];
        $this->assertStringContainsString('[compte bancaire]', $text());

        $this->change(self::A)->assertOk();
        $this->assertStringContainsString("Titulaire : Globale Explore Tours\nIBAN : FR76 3000 6000 0112 3456 7890 189\nBIC : AGRIFRPP", $text());
        $this->assertStringContainsString('Account holder: Globale Explore Tours', $text('en'));

        $html = view('quote-pdf', ['quote' => $q, 'agency' => config('agency'), 'account' => ['holder' => 'GET SAS'] + BankAccount::current(), 'logo' => '', 'client' => '', 'details' => '',
            'program' => [], 'main' => $q->lines->first(), 'extras' => collect(), 'schedule' => $q->schedule(), 'vat' => []])->render();
        $this->assertStringContainsString('IBAN : FR76 3000 6000 0112 3456 7890 189 - BIC : AGRIFRPP', $html);
        $this->assertStringContainsString('Titulaire : GET SAS', $html);
        $this->assertStringStartsWith('%PDF', QuotePdf::render($q->fresh()));
    }

    public function test_clients_with_the_old_account_are_listed_until_told(): void
    {
        $this->actAs();
        $this->sentQuote('Avant'); // parti quand aucun compte n'existait : il n'en a pas d'ancien
        $this->travel(1)->hours();
        $this->change(self::A)->assertOk();
        $this->travel(1)->hours();
        $lemoine = $this->sentQuote('Lemoine');
        $girard = $this->sentQuote('Girard')->accept();
        $paid = $this->sentQuote('Paye')->accept();
        $paid->payments()->create(['amount_cents' => 300000, 'method' => 'virement', 'received_on' => today()]);
        $paid->sync();
        $this->assertSame([], $this->waiting());

        $this->travel(1)->hours();
        $this->change(self::A, ['bank' => 'Autre nom'])->assertOk();
        $this->assertSame([], $this->waiting(), 'le même IBAN ne change rien pour les clients');
        $this->change(self::B)->assertOk();
        $this->assertSame(['Claire Girard', 'Claire Lemoine'], $this->waiting());
        $list = collect($this->getJson('/api/bank-account')->json('holders_of_old'))->keyBy('name');
        $this->assertSame(['deposit', 99000, $girard->id], [$list['Claire Girard']['kind'], $list['Claire Girard']['amount_cents'], $list['Claire Girard']['trip_file_id']]);
        $this->assertSame(['quote', $lemoine->id], [$list['Claire Lemoine']['kind'], $list['Claire Lemoine']['quote_id']]);

        // Le message tout prêt, envoyé : il porte le nouvel IBAN.
        $c = $girard->contact_id;
        $message = collect($this->getJson("/api/contacts/$c/compose?trip_file_id={$girard->id}")->json('templates'))->firstWhere('key', 'compte')['texts']['fr']['message'];
        $this->assertStringContainsString('FR14 2004 1010 0505 0001 3M02 606', $message);
        $this->travel(1)->minutes();
        $this->postJson("/api/contacts/$c/messages", ['uid' => 'u1', 'channel' => 'whatsapp', 'template' => 'compte', 'subject' => null, 'message' => $message, 'trip_file_id' => $girard->id])->assertNoContent();
        $this->assertSame(['Claire Lemoine'], $this->waiting());
        $this->assertNull(collect($this->getJson("/api/contacts/$c/compose?trip_file_id={$girard->id}")->json('templates'))->firstWhere('key', 'compte'));

        // Prévenu au téléphone, une seule fois dans l'historique.
        $l = $lemoine->travelRequest->contact_id;
        $this->postJson("/api/bank-account/told/$l")->assertOk();
        $this->postJson("/api/bank-account/told/$l")->assertOk();
        $this->assertSame(1, Exchange::where('exchangeable_id', $l)->where('template', 'compte')->count());
        $this->assertSame([], $this->waiting());

        // Retour à l'ancien compte : ce sont ceux qui ont reçu l'autre qu'il faut prévenir.
        $this->travel(1)->minutes();
        $this->change(self::A)->assertOk();
        $this->assertSame(['Claire Girard', 'Claire Lemoine'], $this->waiting());
    }

    public function test_a_wrong_account_put_right_before_any_email_warns_nobody(): void
    {
        $this->actAs();
        $this->change(self::A)->assertOk();
        $this->travel(1)->hours();
        $this->sentQuote('Lemoine');
        $this->travel(1)->hours();
        $this->change(self::B)->assertOk();
        $this->travel(1)->minutes();
        $this->change(self::A)->assertOk();
        $this->assertSame([], $this->waiting());
    }

    public function test_a_payment_template_that_lost_the_account_is_named(): void
    {
        $this->actAs();
        $texts = array_fill_keys(['fr', 'en', 'es'], ['subject' => 'Acompte', 'body' => 'Payez {montant}. {compte bancaire}']);
        $this->putJson('/api/email-templates/acompte', ['texts' => $texts])->assertOk();
        $this->getJson('/api/bank-account')->assertJsonPath('templates_without', []);
        $texts['es']['body'] = 'Pague {montant}.';
        $this->putJson('/api/email-templates/acompte', ['texts' => $texts])->assertOk();
        $this->getJson('/api/bank-account')->assertJsonPath('templates_without', [['key' => 'acompte', 'name' => 'Demande d\'acompte']]);
    }
}
