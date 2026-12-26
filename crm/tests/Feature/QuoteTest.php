<?php

namespace Tests\Feature;

use App\Enums\RequestStage;
use App\Enums\Role;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Quote;
use App\Models\SiteMessage;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use App\Services\QuotePdf;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class QuoteTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-22 10:00:00');
    }

    private function actAs(Role $role, string $email = 'x@get.fr'): User
    {
        $user = User::create(['name' => 'x', 'email' => $email, 'password' => 'secret-pass-123', 'role' => $role])->fresh();
        Sanctum::actingAs($user);

        return $user;
    }

    private function demande(array $request = [], array $contact = []): TravelRequest
    {
        $c = Contact::create($contact + ['civility' => 'Mme', 'first_name' => 'Claire', 'last_name' => 'Lemoine', 'email' => 'claire@example.test', 'address' => "12 rue des Carmes\n59000 Lille"]);

        return TravelRequest::create($request + [
            'contact_id' => $c->id, 'destination' => 'Maroc', 'desired_start' => '2027-03-14', 'desired_end' => '2027-03-21', 'travelers_count' => 2,
        ]);
    }

    private function body(array $over = []): array
    {
        return $over + [
            'subject' => 'Séjour : Maroc', 'departure_on' => '2027-03-14', 'return_on' => '2027-03-21', 'travelers_count' => 2,
            'program' => "7 nuits en riad\nTransferts", 'validity_days' => 7,
            'lines' => [
                ['label' => 'Séjour', 'quantity' => 2, 'unit_price_cents' => 145000, 'vat_rate' => 20],
                ['label' => 'Assurance voyage', 'quantity' => 2, 'unit_price_cents' => 6500, 'vat_rate' => 0],
            ],
        ];
    }

    private function draft(?TravelRequest $r = null): int
    {
        $id = $this->postJson('/api/requests/'.($r ?? $this->demande())->id.'/quote')->assertCreated()->json('id');
        $this->putJson("/api/quotes/$id", $this->body())->assertOk();

        return $id;
    }

    public function test_a_quote_starts_from_the_request_and_a_second_click_opens_the_same_one(): void
    {
        $this->actAs(Role::Direction);
        $r = $this->demande();

        $q = $this->postJson("/api/requests/{$r->id}/quote")->assertCreated()
            ->assertJson(['subject' => 'Séjour : Maroc', 'departure_on' => '2027-03-14', 'travelers_count' => 2, 'validity_days' => 7, 'valid_until' => '2026-12-29', 'client_name' => 'Mme Claire Lemoine'])
            ->assertJsonCount(3, 'lines')->json();
        $this->postJson("/api/requests/{$r->id}/quote")->assertOk()->assertJson(['id' => $q['id']]);
        $this->assertSame(1, Quote::count());
    }

    public function test_saving_computes_total_and_payment_schedule(): void
    {
        $this->actAs(Role::Direction);
        $id = $this->draft();

        $this->getJson("/api/quotes/$id")->assertJson([
            'total_cents' => 303000,
            'schedule' => ['deposit_cents' => 99990, 'balance_cents' => 203010, 'balance_due_on' => '2027-02-02'],
        ]);
        $this->assertSame([20 => 48333], Quote::find($id)->vatIncluded());

        // Départ dans moins de 40 jours : tout est dû à la réservation.
        $this->putJson("/api/quotes/$id", $this->body(['departure_on' => '2027-01-20', 'return_on' => '2027-01-27']))
            ->assertJson(['schedule' => ['deposit_cents' => 303000, 'balance_cents' => 0, 'balance_due_on' => null]]);
    }

    public function test_an_unfinished_draft_is_kept_but_cannot_be_sent(): void
    {
        $this->actAs(Role::Direction);
        $id = $this->draft();
        $this->putJson("/api/quotes/$id", $this->body(['subject' => '', 'departure_on' => null, 'lines' => []]))->assertOk();

        $this->postJson("/api/quotes/$id/sent")->assertStatus(422)->assertJson(['message' => 'Donnez un titre au séjour.']);
        $this->getJson("/api/quotes/$id/pdf?envoi=1")->assertStatus(422);
        $this->getJson("/api/quotes/$id")->assertJson(['status' => 'brouillon']);

        $this->putJson("/api/quotes/$id", $this->body(['departure_on' => '2026-03-14']));
        $this->postJson("/api/quotes/$id/sent")->assertStatus(422)->assertJson(['message' => 'Le départ est déjà passé.']);
    }

    public function test_the_quote_carries_how_to_reach_the_client(): void
    {
        $this->actAs(Role::Direction);
        $r = $this->demande([], ['phone' => '+33 6 12 34 56 78', 'country' => 'France']);
        $id = $this->draft($r);
        $details = fn () => $this->getJson("/api/quotes/$id")->json('client_details');

        $this->assertSame("12 rue des Carmes\n59000 Lille\nFrance\n+33 6 12 34 56 78\nclaire@example.test", $details());
        $r->contact->update(['address' => '12 rue des Carmes, 59000 Lille, FRANCE', 'phone' => null]);
        $this->assertSame("12 rue des Carmes, 59000 Lille, FRANCE\nclaire@example.test", $details());
        $this->assertStringStartsWith('%PDF', QuotePdf::render(Quote::find($id)));
    }

    public function test_sending_freezes_the_quote_moves_the_request_and_plans_the_follow_up(): void
    {
        $this->actAs(Role::Direction);
        $r = $this->demande(['stage' => RequestStage::New]);
        $id = $this->draft($r);
        $this->travel(5)->days(); // la validité part de l'envoi, pas de la création

        $this->postJson("/api/quotes/$id/sent", ['to' => 'claire@example.test', 'subject' => 'Votre devis', 'message' => 'Bonjour'])
            ->assertOk()->assertJson(['status' => 'envoye', 'valid_until' => '2027-01-03']);

        $r->refresh();
        $this->assertSame(RequestStage::QuoteSent, $r->stage);
        $this->assertSame('2026-12-30 09:00', $r->next_follow_up_at->format('Y-m-d H:i'));
        $this->putJson("/api/quotes/$id", $this->body())->assertStatus(422);
        $this->postJson("/api/quotes/$id/sent")->assertStatus(422);

        // La fiche corrigée ensuite ne change pas ce que le client a reçu.
        $r->contact->update(['last_name' => 'Durand']);
        $r->contact->update(['phone' => '+33 6 99 99 99 99', 'country' => 'Belgique']);
        $this->getJson("/api/quotes/$id")->assertJson(['client_name' => 'Mme Claire Lemoine', 'client_details' => "12 rue des Carmes\n59000 Lille\nclaire@example.test"]);

        $fiche = $this->getJson("/api/contacts/{$r->contact_id}")->assertOk()->json();
        $this->assertSame($id, $fiche['requests'][0]['quotes'][0]['id']);
        $labels = array_column($fiche['history'], 'label');
        $this->assertContains('Devis GE-20261222-0001 envoyé à claire@example.test', $labels);
        $this->assertCount(1, array_filter($fiche['history'], fn ($h) => $h['action'] === 'request.stage'));
    }

    public function test_accepting_creates_the_trip_file_once(): void
    {
        $this->actAs(Role::Direction);
        $id = $this->draft($r = $this->demande());
        $this->postJson("/api/quotes/$id/accept")->assertStatus(422); // pas encore envoyé
        $this->postJson("/api/quotes/$id/sent")->assertOk();

        $this->postJson("/api/quotes/$id/accept")->assertOk()->assertJson(['status' => 'accepte']);
        $this->postJson("/api/quotes/$id/accept")->assertStatus(422);

        $this->assertSame(1, TripFile::count());
        $this->assertSame(303000, TripFile::first()->total_cents);
        $this->assertSame(RequestStage::Won, $r->fresh()->stage);
        $this->postJson("/api/quotes/$id/version")->assertStatus(422);
    }

    public function test_refusal_keeps_the_request_open_and_a_new_version_copies_everything(): void
    {
        $this->actAs(Role::Direction);
        $id = $this->draft($r = $this->demande());
        $this->postJson("/api/quotes/$id/sent");
        $this->postJson("/api/quotes/$id/refuse")->assertStatus(422);
        $this->postJson("/api/quotes/$id/refuse", ['reason' => 'Prix'])->assertOk()->assertJson(['status' => 'refuse', 'refusal_reason' => 'Prix']);
        $this->assertTrue($r->fresh()->stage->isActive());

        $v2 = $this->postJson("/api/quotes/$id/version")->assertOk()
            ->assertJson(['version' => 2, 'status' => 'brouillon', 'total_cents' => 303000, 'program' => "7 nuits en riad\nTransferts", 'refusal_reason' => null])
            ->assertJsonPath('lines.0.vat_rate', 20)->json('id');
        $this->postJson("/api/quotes/$id/version")->assertJson(['id' => $v2]); // un second clic ne crée pas de V3

        $this->getJson('/api/quotes')->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', $v2);
        $this->getJson("/api/quotes/$id")->assertJson(['is_latest' => false, 'status' => 'refuse']);
    }

    public function test_an_answer_goes_to_the_latest_version_only(): void
    {
        $this->actAs(Role::Direction);
        $id = $this->draft();
        $this->postJson("/api/quotes/$id/sent");
        $this->postJson("/api/quotes/$id/version")->assertOk();
        $this->postJson("/api/quotes/$id/accept")->assertStatus(422);
        $this->assertSame(0, TripFile::count());
    }

    public function test_a_sent_quote_expires_by_itself(): void
    {
        $this->actAs(Role::Direction);
        $id = $this->draft();
        $this->postJson("/api/quotes/$id/sent");
        $count = fn (string $f) => $this->getJson('/api/quotes')->json("meta.counts.$f");
        $this->assertSame([1, 0, 0], [$count('envoye'), $count('relance'), $count('expire')]);

        $this->travelTo('2026-12-25 12:00:00'); // J+3
        $this->assertSame([1, 1, 0], [$count('envoye'), $count('relance'), $count('expire')]);
        $this->getJson('/api/quotes?filter=relance')->assertJsonPath('data.0.to_follow_up', true);

        $this->travelTo('2026-12-29 23:00:00'); // dernier jour : encore valable
        $this->getJson("/api/quotes/$id")->assertJson(['status' => 'envoye']);

        $this->travelTo('2026-12-30 00:30:00');
        $this->getJson("/api/quotes/$id")->assertJson(['status' => 'expire']);
        $this->assertSame([0, 0, 1], [$count('envoye'), $count('relance'), $count('expire')]);
        $this->postJson("/api/quotes/$id/accept")->assertStatus(422);
        $this->postJson("/api/quotes/$id/version")->assertOk()->assertJson(['valid_until' => '2027-01-06']);
    }

    public function test_a_closed_request_gets_no_quote(): void
    {
        $this->actAs(Role::Direction);
        $r = $this->demande(['stage' => RequestStage::Lost]);
        $this->postJson("/api/requests/{$r->id}/quote")->assertStatus(422);
        $this->assertSame(0, Quote::count());
    }

    public function test_an_apporteur_only_reaches_quotes_of_their_own_contacts(): void
    {
        $this->actAs(Role::Direction);
        $id = $this->draft($r = $this->demande());

        $user = $this->actAs(Role::Apporteur, 'a@get.fr');
        $mine = Apporteur::create(['user_id' => $user->id, 'name' => 'A']);
        $this->getJson("/api/quotes/$id")->assertForbidden();
        $this->getJson("/api/quotes/$id/pdf")->assertForbidden();
        $this->putJson("/api/quotes/$id", $this->body())->assertForbidden();
        foreach (['sent', 'accept', 'refuse', 'version'] as $action) {
            $this->postJson("/api/quotes/$id/$action", ['reason' => 'x'])->assertForbidden();
        }
        $this->postJson("/api/requests/{$r->id}/quote")->assertForbidden();
        $this->getJson('/api/quotes')->assertJsonPath('meta.total', 0);

        $r->update(['apporteur_id' => $mine->id]);
        Sanctum::actingAs($user->fresh());
        $this->getJson("/api/quotes/$id")->assertOk();
        $this->getJson('/api/quotes')->assertJsonPath('meta.total', 1);
    }

    public function test_the_pdf_is_a_pdf_and_typed_text_cannot_inject_markup(): void
    {
        $this->actAs(Role::Direction);
        $id = $this->draft();
        $this->putJson("/api/quotes/$id", $this->body(['subject' => '<script>x</script><img src="http://example.test/a.png">']));

        $res = $this->get("/api/quotes/$id/pdf")->assertOk()->assertHeader('content-type', 'application/pdf');
        $this->assertStringStartsWith('%PDF', $res->getContent());
        $html = view('quote-pdf', ['quote' => Quote::find($id), 'agency' => config('agency'), 'account' => null, 'logo' => '', 'client' => '', 'details' => '', 'program' => [], 'main' => null, 'extras' => collect(), 'schedule' => null, 'vat' => []])->render();
        $this->assertStringNotContainsString('<script>x', $html);
    }

    public function test_lines_reject_unknown_vat_and_bad_quantities(): void
    {
        $this->actAs(Role::Direction);
        $id = $this->draft();
        $this->putJson("/api/quotes/$id", $this->body(['lines' => [['label' => 'x', 'quantity' => 0, 'unit_price_cents' => 1, 'vat_rate' => 13]]]))
            ->assertStatus(422)->assertJsonValidationErrors(['lines.0.quantity', 'lines.0.vat_rate']);
        $this->getJson("/api/quotes/$id")->assertJsonCount(2, 'lines');
    }

    public function test_the_client_picker_shows_open_trips_and_their_quote(): void
    {
        $this->actAs(Role::Direction);
        $id = $this->draft($this->demande());
        Contact::create(['last_name' => 'Sans demande', 'email' => 'sans@example.test']);
        $won = Contact::create(['last_name' => 'Gagné', 'phone' => '0612345678']);
        TravelRequest::create(['contact_id' => $won->id, 'destination' => 'Japon', 'stage' => RequestStage::Won]);
        Contact::create(['last_name' => 'Archivé', 'email' => 'arch@example.test'])->forceFill(['archived_at' => now()])->save();

        $this->getJson('/api/quotes/clients')->assertOk()->assertJsonCount(3, 'data')->assertJson(['more' => false]);
        $this->getJson('/api/quotes/clients?q=lemoine')->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.trips.0.destination', 'Maroc')->assertJsonPath('data.0.trips.0.quote', ['id' => $id, 'status' => 'brouillon']);
        $this->getJson('/api/quotes/clients?q=sans')->assertJsonPath('data.0.trips', [])->assertJsonPath('data.0.returning', false);
        $this->getJson('/api/quotes/clients?q=06123')->assertJsonPath('data.0.trips', [])->assertJsonPath('data.0.returning', true);
        $this->getJson('/api/quotes/clients?q=archiv')->assertJsonCount(0, 'data');
    }

    public function test_a_quote_can_start_from_a_client_without_a_request(): void
    {
        $this->actAs(Role::Direction);
        $c = Contact::create(['last_name' => 'Test', 'email' => 't@example.test']);
        $this->postJson('/api/quotes', ['contact_id' => $c->id])->assertStatus(422)->assertJsonValidationErrors('destination');

        $q = $this->postJson('/api/quotes', ['contact_id' => $c->id, 'destination' => 'Pérou'])->assertCreated()
            ->assertJson(['subject' => 'Séjour : Pérou', 'status' => 'brouillon', 'contact' => ['id' => $c->id]])->json();
        $this->assertNotNull(TravelRequest::first()->next_follow_up_at);

        // Recommencer après une coupure ne crée rien de plus.
        $this->postJson('/api/quotes', ['contact_id' => $c->id, 'destination' => ' perou '])->assertOk()->assertJson(['id' => $q['id']]);
        $this->assertSame([1, 1], [TravelRequest::count(), Quote::count()]);

        $c->forceFill(['archived_at' => now()])->save();
        $this->postJson('/api/quotes', ['contact_id' => $c->id, 'destination' => 'Chili'])->assertStatus(422);
    }

    public function test_a_quote_can_start_from_a_new_client_and_nothing_is_left_half_done(): void
    {
        $this->actAs(Role::Direction);
        $new = ['first_name' => 'Nadia', 'last_name' => 'Belkacem', 'email' => 'nadia@example.test', 'destination' => 'Japon'];
        $this->postJson('/api/quotes', ['email' => null] + $new)->assertStatus(422);
        $this->postJson('/api/quotes', ['destination' => ''] + $new)->assertStatus(422);
        $this->assertSame(0, Contact::count());

        $this->postJson('/api/quotes', $new)->assertCreated()->assertJson(['client_name' => 'Nadia Belkacem', 'destination' => 'Japon']);
        $this->postJson('/api/quotes', $new)->assertStatus(409)->assertJson(['duplicate' => true, 'duplicate_id' => Contact::first()->id, 'duplicate_name' => 'Nadia Belkacem', 'duplicate_archived' => false]);

        Quote::creating(fn () => throw new \RuntimeException('panne'));
        $this->postJson('/api/quotes', ['email' => 'autre@example.test'] + $new)->assertStatus(500);
        $this->assertSame([1, 1, 1], [Contact::count(), TravelRequest::count(), Quote::count()]);
    }

    public function test_only_a_draft_can_be_deleted_and_only_by_an_admin(): void
    {
        $this->actAs(Role::Direction);
        $id = $this->draft($r = $this->demande());
        $this->deleteJson("/api/quotes/$id")->assertOk();
        $this->assertSame([0, 1], [Quote::count(), TravelRequest::count()]);

        $id = $this->draft($r);
        $this->postJson("/api/quotes/$id/sent")->assertOk();
        $this->deleteJson("/api/quotes/$id")->assertStatus(422);
        $v2 = $this->postJson("/api/quotes/$id/version")->json('id');
        $this->deleteJson("/api/quotes/$v2")->assertOk();
        $this->getJson("/api/quotes/$id")->assertJson(['is_latest' => true, 'status' => 'envoye']);

        $user = $this->actAs(Role::Apporteur, 'a@get.fr');
        $mine = Apporteur::create(['user_id' => $user->id, 'name' => 'A']);
        $other = Contact::first();
        Sanctum::actingAs($user->fresh());
        $this->getJson('/api/quotes/clients')->assertJsonCount(0, 'data');
        $this->postJson('/api/quotes', ['contact_id' => $other->id, 'destination' => 'Chili'])->assertForbidden();
        $own = $this->postJson('/api/quotes', ['last_name' => 'A lui', 'email' => 'lui@example.test', 'destination' => 'Chili'])->assertCreated()->json('id');
        $this->assertSame($mine->id, Quote::find($own)->travelRequest->apporteur_id);
        $this->deleteJson("/api/quotes/$own")->assertForbidden();
    }

    public function test_a_quote_never_looks_like_a_new_request_from_the_site(): void
    {
        $this->actAs(Role::Direction);
        $c = Contact::create(['last_name' => 'Du site', 'email' => 's@example.test', 'source' => 'site']);
        $this->postJson('/api/quotes', ['contact_id' => $c->id, 'destination' => 'Japon', 'source' => 'site'])->assertStatus(422);

        $this->postJson('/api/quotes', ['contact_id' => $c->id, 'destination' => 'Japon', 'source' => 'whatsapp'])->assertCreated();
        $r = TravelRequest::sole();
        $this->assertSame(['whatsapp', RequestStage::InDiscussion, true], [$r->source, $r->stage, $r->created_with_quote]);
        $this->postJson('/api/quotes', ['contact_id' => $c->id, 'destination' => 'Chili'])->assertCreated();
        $this->postJson('/api/requests', ['contact_id' => $c->id, 'destination' => 'Pérou'])->assertCreated()->assertJson(['source' => 'autre', 'stage' => 'nouveau']);

        $this->getJson('/api/requests?source=site')->assertJsonPath('meta.total', 0);
        $this->assertSame(0, $this->getJson('/api/inbox-counts')->assertOk()->json('requests'));
    }

    public function test_a_new_client_who_calls_keeps_the_channel_on_the_record_and_the_trip(): void
    {
        $this->actAs(Role::Direction);
        $this->postJson('/api/quotes', ['last_name' => 'Appel', 'phone' => '0612345678', 'destination' => 'Japon', 'source' => 'telephone'])->assertCreated();
        $this->assertSame(['telephone', 'telephone'], [Contact::sole()->source, TravelRequest::sole()->source]);
    }

    public function test_a_site_request_says_when_the_client_already_has_a_quote_under_way(): void
    {
        $this->actAs(Role::Direction);
        $c = Contact::create(['last_name' => 'Deux fois', 'email' => 'd@example.test']);
        $quote = $this->postJson('/api/quotes', ['contact_id' => $c->id, 'destination' => 'Japon', 'source' => 'telephone'])->json('id');
        $site = TravelRequest::create(['contact_id' => $c->id, 'destination' => 'Japon', 'source' => 'site']);

        $this->getJson('/api/requests?source=site')->assertJsonPath('data.0.other_quote.id', $quote)->assertJsonPath('data.0.other_quote.status', 'brouillon');

        // Refusé : plus rien en cours.
        $this->putJson("/api/quotes/$quote", $this->body())->assertOk();
        $this->postJson("/api/quotes/$quote/sent")->assertOk();
        $this->postJson("/api/quotes/$quote/refuse", ['reason' => 'Trop cher'])->assertOk();
        $this->getJson('/api/requests?source=site')->assertJsonPath('data.0.other_quote', null);

        // Son propre devis n'est pas « un autre ».
        $this->draft($site);
        $this->getJson('/api/requests?source=site')->assertJsonPath('data.0.other_quote', null);
    }

    public function test_deleting_a_draft_takes_away_only_the_trip_it_brought(): void
    {
        $this->actAs(Role::Direction);
        $c = Contact::create(['last_name' => 'Test', 'email' => 't@example.test']);
        $start = fn (string $to) => $this->postJson('/api/quotes', ['contact_id' => $c->id, 'destination' => $to])->assertCreated();

        $q = $start('Japon')->assertJsonPath('request.goes_with_draft', true)->json('id');
        $this->putJson("/api/quotes/$q", $this->body())->assertOk()->assertJsonPath('request.goes_with_draft', true);
        $this->deleteJson("/api/quotes/$q")->assertOk();
        $this->assertSame([0, 1], [TravelRequest::count(), Contact::count()]);

        // Le voyage a été complété depuis : il reste.
        $q = $start('Chili')->json('id');
        $this->travel(5)->minutes();
        $this->patchJson('/api/requests/'.TravelRequest::sole()->id, ['notes' => 'Avec deux enfants'])->assertOk();
        $this->getJson("/api/quotes/$q")->assertJsonPath('request.goes_with_draft', false);
        $this->deleteJson("/api/quotes/$q")->assertOk();
        $this->assertSame(1, TravelRequest::count());

        // Un échange a été noté depuis : il reste aussi.
        $q = $start('Pérou')->json('id');
        $this->postJson("/api/contacts/{$c->id}/exchanges", ['outcome' => 'note', 'body' => 'Rappeler lundi'])->assertSuccessful();
        $this->deleteJson("/api/quotes/$q")->assertOk();
        $this->assertSame(2, TravelRequest::count());
    }

    public function test_requests_the_team_added_before_leave_the_site_list(): void
    {
        $c = Contact::create(['last_name' => 'Avant', 'email' => 'a@example.test', 'source' => 'site']);
        $make = fn (array $f) => TravelRequest::create($f + ['contact_id' => $c->id, 'source' => 'site'])->id;
        $form = $make(['external_uid' => 'site:1', 'destination' => 'Maroc']);
        $noted = $make(['notes' => "Message du site : Bonjour\n\nUn séjour ?"]);
        $linked = $make(['notes' => 'réécrit par l\'équipe']);
        SiteMessage::create(['name' => 'A', 'email' => 'a@example.test', 'message' => 'x', 'received_at' => now(), 'contact_id' => $c->id, 'travel_request_id' => $linked]);
        $ours = $make(['destination' => 'Japon']);

        $migration = require database_path('migrations/2026_12_23_000001_tell_site_requests_from_ours.php');
        $migration->down();
        $migration->up();

        $this->assertSame([$form, $noted, $linked], TravelRequest::where('source', 'site')->orderBy('id')->pluck('id')->all());
        $this->assertSame('autre', TravelRequest::find($ours)->source);
    }

    public function test_a_selection_deletes_drafts_only_and_postpones_follow_ups(): void
    {
        $this->actAs(Role::Direction);
        $sent = $this->draft($r = $this->demande());
        $this->postJson("/api/quotes/$sent/sent")->assertOk();
        $c = Contact::create(['last_name' => 'Autre', 'email' => 'o@example.test']);
        $draft = $this->postJson('/api/quotes', ['contact_id' => $c->id, 'destination' => 'Japon'])->json('id');

        $this->postJson('/api/quotes/bulk', ['ids' => [$sent, $draft], 'action' => 'follow_up'])->assertStatus(422);
        $this->postJson('/api/quotes/bulk', ['ids' => [$sent, $draft], 'action' => 'follow_up', 'next_follow_up_at' => '2027-01-05 09:00'])
            ->assertOk()->assertExactJson(['done' => 2, 'kept' => []]);
        $this->assertSame('2027-01-05', $r->fresh()->next_follow_up_at->toDateString());

        // Il expire demain : reporter ne le sort pas de « À relancer », et on le dit.
        $this->travelTo('2026-12-28 10:00:00');
        $ref = Quote::find($sent)->reference;
        $this->postJson('/api/quotes/bulk', ['ids' => [$sent], 'action' => 'follow_up', 'next_follow_up_at' => '2027-01-05 09:00'])->assertExactJson(['done' => 1, 'kept' => [$ref]]);

        $this->postJson('/api/quotes/bulk', ['ids' => [$sent, $draft], 'action' => 'delete'])->assertOk()->assertExactJson(['done' => 1, 'kept' => [$ref]]);
        $this->assertSame([$sent], Quote::pluck('id')->all());

        $user = $this->actAs(Role::Apporteur, 'a@get.fr');
        Apporteur::create(['user_id' => $user->id, 'name' => 'A']);
        Sanctum::actingAs($user->fresh());
        $this->postJson('/api/quotes/bulk', ['ids' => [$sent], 'action' => 'delete'])->assertExactJson(['done' => 0, 'kept' => []]);
        $own = $this->postJson('/api/quotes', ['last_name' => 'A lui', 'email' => 'lui@example.test', 'destination' => 'Chili'])->json('id');
        $this->postJson('/api/quotes/bulk', ['ids' => [$own], 'action' => 'delete'])->assertForbidden();
        $this->postJson('/api/quotes/bulk', ['ids' => [$own], 'action' => 'follow_up', 'next_follow_up_at' => '2027-01-05 09:00'])->assertJson(['done' => 1]);
    }
}
