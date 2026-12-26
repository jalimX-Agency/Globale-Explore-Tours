<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Exchange;
use App\Models\Quote;
use App\Models\Task;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MessagesTest extends TestCase
{
    use RefreshDatabase;

    private const KEY = 'test-intake-key-test-intake-key-0123';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-24 10:00:00');
        config(['services.intake.key' => self::KEY]);
    }

    private function actAs(string $email = 'laura@get.fr', Role $role = Role::Direction): User
    {
        $user = User::firstOrCreate(['email' => $email], ['name' => explode('@', $email)[0], 'password' => 'secret-pass-123', 'role' => $role])->fresh();
        Sanctum::actingAs($user);

        return $user;
    }

    /** Un devis de 3 000 € envoyé aujourd'hui, valable jusqu'au 31/12. */
    private function quote(string $last = 'Lemoine', array $contact = [], array $quote = []): Quote
    {
        $c = Contact::create($contact + ['first_name' => 'Claire', 'last_name' => $last, 'email' => strtolower($last).'@example.test']);
        $r = TravelRequest::create(['contact_id' => $c->id, 'destination' => 'Maroc', 'stage' => 'en_discussion', 'apporteur_id' => $c->apporteur_id]);
        $q = Quote::create($quote + ['travel_request_id' => $r->id, 'subject' => 'Séjour', 'destination' => 'Maroc', 'departure_on' => '2027-03-14', 'return_on' => '2027-03-21', 'travelers_count' => 2]);
        $q->lines()->create(['label' => 'Séjour', 'quantity' => 1, 'unit_price_cents' => 300000]);
        $q->recalculateTotal();
        $q->fresh()->markSent();

        return $q->fresh();
    }

    private function complete(TripFile $f): void
    {
        $f->travelers()->get()->each(fn ($t) => $t->update(['first_name' => 'P', 'last_name' => 'N', 'birth_date' => '1985-05-05', 'passport_expires_on' => '2034-01-01']));
        $f->sync();
    }

    private function compose(Contact|int $c, array $about = [])
    {
        return $this->getJson('/api/contacts/'.(is_int($c) ? $c : $c->id).'/compose?'.http_build_query($about));
    }

    private function send(int $contact, array $with = [])
    {
        return $this->postJson("/api/contacts/$contact/messages", $with + ['uid' => uniqid('', true), 'channel' => 'email', 'template' => 'relance', 'subject' => 'Objet', 'message' => 'Bonjour']);
    }

    private function titles(): array
    {
        return array_column($this->getJson('/api/notifications')->assertOk()->json('data'), 'title');
    }

    public function test_the_window_opens_with_the_right_message_in_the_clients_language(): void
    {
        $this->actAs();
        $q = $this->quote(contact: ['language' => 'en']);
        $c = $q->travelRequest->contact_id;

        $r = $this->compose($c, ['quote_id' => $q->id])->assertOk()->assertJson(['best' => 'relance', 'contact' => ['language' => 'en'], 'reminders' => ['default' => '2026-12-31', 'optional' => false]]);
        $r->assertJsonPath('templates.0.texts.fr.message', "Bonjour Claire,\n\nAvez-vous pu regarder notre devis pour Maroc ? Il est valable jusqu'au 31/12/2026.\n\nSi quelque chose ne convient pas (dates, hôtels, budget), dites-le-nous : nous l'adaptons.");
        $this->assertStringContainsString('valid until 31 December 2026', $r->json('templates.0.texts.en.message'));
        $this->assertStringContainsString('31 de diciembre de 2026', $r->json('templates.0.texts.es.message'));
        $this->assertSame(['demain', 'dans 3 jours', 'le 31/12, dernier jour du devis'], array_column($r->json('reminders.options'), 'label'));

        // Le devis accepté : l'acompte, puis les voyageurs, puis le solde.
        $f = $q->accept();
        $r = $this->compose($c, ['trip_file_id' => $f->id])->assertJson(['best' => 'acompte', 'reminders' => ['default' => '2026-12-27', 'optional' => true]]);
        $this->assertSame(['acompte', 'voyageurs'], array_column($r->json('templates'), 'key'));
        $this->assertStringContainsString('the deposit of €990 by', $r->json('templates.0.texts.en.message'));
        $this->assertStringContainsString("- Voyageur 2 : nom et prénom comme sur le passeport, date de naissance, une photo de la page d'identité du passeport", $r->json('templates.1.texts.fr.message'));

        $f->payments()->create(['amount_cents' => 99050, 'received_on' => '2026-12-24', 'method' => 'virement']);
        $this->complete($f->fresh());
        $r = $this->compose($c, ['trip_file_id' => $f->id])->assertJson(['best' => 'solde']);
        $this->assertSame(['solde', 'confirme'], array_column($r->json('templates'), 'key'));
        $this->assertStringContainsString("Quedan 2.009,50\u{A0}€ por pagar", $r->json('templates.0.texts.es.message'));
        $this->assertStringContainsString('avant le 02/02/2027', $r->json('templates.1.texts.fr.message'));

        // Tout payé : la confirmation ne réclame plus de solde.
        $f->payments()->create(['amount_cents' => 200950, 'received_on' => '2026-12-24', 'method' => 'virement']);
        $f->fresh()->sync();
        $r = $this->compose($c, ['trip_file_id' => $f->id])->assertJson(['best' => 'confirme']);
        $this->assertStringNotContainsString('solde', $r->json('templates.0.texts.fr.message'));
    }

    public function test_a_message_is_recorded_once_and_moves_the_follow_up(): void
    {
        $this->actAs();
        $q = $this->quote();
        $c = $q->travelRequest->contact_id;
        $mail = ['uid' => 'abc', 'quote_id' => $q->id, 'remind_on' => '2026-12-31'];
        $this->send($c, $mail)->assertNoContent();
        $this->send($c, $mail)->assertNoContent();

        $this->assertSame(1, Exchange::count());
        $this->assertSame('2026-12-31 09:00', $q->travelRequest->fresh()->next_follow_up_at->format('Y-m-d H:i'));
        $this->getJson("/api/contacts/$c")->assertJsonPath('requests.0.last_message.template', 'relance');
        $h = collect($this->getJson("/api/contacts/$c")->json('history'))->firstWhere('action', 'exchange');
        $this->assertSame(['Email envoyé : Relance du devis', "Objet : Objet\n\nBonjour", null], [$h['label'], $h['message'], $h['note']]);
        $this->assertNotNull($this->compose($c, ['quote_id' => $q->id])->json('templates.0.sent_at'));

        $this->send($c, ['remind_on' => '2026-12-24'])->assertStatus(422);
        $this->send($c, ['message' => ''])->assertStatus(422);
        $other = $this->quote('Girard');
        $this->send($c, ['quote_id' => $other->id])->assertNotFound();
    }

    public function test_a_trip_reminder_is_a_task_that_goes_away_once_paid(): void
    {
        $me = $this->actAs();
        $f = $this->quote()->accept();
        $this->travelTo('2026-12-24 10:05:00');
        $this->send($f->contact_id, ['trip_file_id' => $f->id, 'template' => 'acompte', 'remind_on' => '2026-12-27']);
        $this->send($f->contact_id, ['trip_file_id' => $f->id, 'template' => 'acompte', 'remind_on' => '2026-12-26', 'channel' => 'whatsapp']);

        $this->assertSame(['Relancer Claire Lemoine : demande d\'acompte'], Task::pluck('title')->all());
        $this->getJson("/api/trip-files/{$f->id}")->assertJson(['remind_on' => '2026-12-26', 'last_message' => ['template' => 'acompte'], 'can_write' => true])
            ->assertJsonPath('history.0.label', 'WhatsApp envoyé : Demande d\'acompte');
        $this->assertSame([], $this->titles());

        $this->travelTo('2026-12-26 09:30:00');
        $this->getJson('/api/notifications')->assertJsonPath('data.0.target', ['type' => 'trip', 'id' => $f->id])->assertJsonPath('unread', 1);

        $this->complete($f);
        $this->postJson("/api/trip-files/{$f->id}/payments", ['amount_cents' => 99000, 'received_on' => '2026-12-26', 'method' => 'virement'])->assertOk();
        $this->assertSame(0, Task::where('owner_id', $me->id)->count());
        $this->assertSame([], $this->titles());
    }

    public function test_a_quote_without_answer_rings_after_three_days_and_on_its_last_day(): void
    {
        $this->actAs();
        $q = $this->quote();
        $this->assertSame([], $this->titles());

        $this->travelTo('2026-12-27 10:00:00');
        $r = $this->getJson('/api/notifications')->assertJson(['unread' => 1, 'data' => [['title' => 'Devis sans réponse depuis 3 jours', 'action' => 'Relancer', 'target' => ['quote' => $q->id]]]]);
        $this->postJson('/api/notifications/read', ['keys' => [$r->json('data.0.key'), 'inconnue']])->assertJson(['unread' => 0]);
        $this->assertDatabaseCount('notification_reads', 1);
        // Chacun a ses propres lectures.
        $this->actAs('anais@get.fr');
        $this->getJson('/api/notifications')->assertJson(['unread' => 1]);

        $this->send($q->travelRequest->contact_id, ['quote_id' => $q->id, 'remind_on' => '2026-12-31']);
        $this->assertSame([], $this->titles());
        $this->travelTo('2026-12-31 10:00:00');
        $this->assertSame(['Devis valable jusqu\'à aujourd\'hui'], $this->titles());
        $this->getJson('/api/notifications')->assertJson(['unread' => 1]);
        $this->travelTo('2027-01-01 10:00:00');
        $this->assertSame(['Devis expiré sans réponse'], $this->titles());
    }

    public function test_late_balance_and_thanks(): void
    {
        $this->actAs();
        $f = $this->quote()->accept();
        $f->payments()->create(['amount_cents' => 99000, 'received_on' => '2026-12-24', 'method' => 'virement']);
        $this->complete($f->fresh());
        $this->travelTo('2027-02-02 10:00:00'); // le jour prévu n'est pas un retard
        $this->assertSame([], $this->titles());
        $this->travelTo('2027-02-03 10:00:00');
        $this->assertSame(["Solde en retard : 2\u{202F}010\u{A0}€"], $this->titles());
        $this->send($f->contact_id, ['trip_file_id' => $f->id, 'template' => 'solde', 'remind_on' => '2027-02-06']);
        $this->assertSame([], $this->titles());
        $this->travelTo('2027-02-06 10:00:00');
        $this->assertSame(['Relancer Claire Lemoine : rappel du solde'], $this->titles());

        $this->postJson("/api/trip-files/{$f->id}/payments", ['amount_cents' => 201000, 'received_on' => '2027-02-06', 'method' => 'virement'])->assertOk();
        $this->travelTo('2027-03-27 10:00:00');
        TripFile::upkeep();
        $this->assertSame([], $this->titles());
        $this->travelTo('2027-03-28 10:00:00');
        $this->assertSame(['Rentré il y a 7 jours'], $this->titles());
        $this->getJson("/api/trip-files/{$f->id}")->assertJson(['to_thank' => true]);
        $r = $this->compose($f->contact_id, ['trip_file_id' => $f->id])->assertJson(['best' => 'merci']);
        $this->assertStringContainsString('[lien avis]', $r->json('templates.0.texts.fr.message'));
        $this->send($f->contact_id, ['trip_file_id' => $f->id, 'template' => 'merci']);
        $this->assertSame([], $this->titles());
    }

    public function test_an_apporteur_only_writes_to_and_hears_about_their_own_clients(): void
    {
        $this->actAs();
        $theirs = $this->quote('Girard');
        $user = $this->actAs('ali@partner.test', Role::Apporteur);
        $a = Apporteur::create(['user_id' => $user->id, 'name' => 'Ali']);
        $own = $this->quote('Benali', ['apporteur_id' => $a->id]);

        $this->travelTo('2026-12-27 10:00:00');
        $this->assertCount(1, $this->titles());
        $this->compose($own->travelRequest->contact_id)->assertOk();
        $this->compose($theirs->travelRequest->contact_id)->assertForbidden();
        $this->send($theirs->travelRequest->contact_id)->assertForbidden();
        $this->getJson('/api/email-templates')->assertForbidden();
        $this->putJson('/api/email-templates/merci', [])->assertForbidden();
    }

    public function test_templates_are_edited_checked_and_put_back(): void
    {
        $this->actAs();
        $all = $this->getJson('/api/email-templates')->assertOk()->assertJsonCount(10, 'data')->json('data');
        $merci = collect($all)->firstWhere('key', 'merci');
        $texts = $merci['texts'];
        $texts['fr']['body'] = 'Merci {prénom} : {lien avis}';

        $this->putJson('/api/email-templates/merci', ['texts' => $texts, 'review_link' => 'https://g.page/r/abc'])->assertOk()->assertJson(['review_link' => 'https://g.page/r/abc']);
        $this->assertDatabaseCount('email_templates', 1);
        $bad = $texts;
        $bad['es']['subject'] = 'Hola {nombre}';
        $this->putJson('/api/email-templates/merci', ['texts' => $bad])->assertStatus(422)->assertJsonPath('message', '« {nombre} » n\'existe pas. Utilisez les boutons sous le message.');
        $bad['es']['subject'] = '';
        $this->putJson('/api/email-templates/merci', ['texts' => $bad])->assertStatus(422);
        $this->putJson('/api/email-templates/merci', ['texts' => $texts, 'review_link' => 'javascript:alert(1)'])->assertStatus(422);
        $this->putJson('/api/email-templates/rien', ['texts' => $texts])->assertNotFound();

        $this->putJson('/api/email-templates/merci', ['texts' => $merci['originals']])->assertOk();
        $this->assertDatabaseCount('email_templates', 0);
    }

    public function test_the_acknowledgment_uses_the_edited_text_and_joins_the_history(): void
    {
        $this->actAs();
        $texts = collect($this->getJson('/api/email-templates')->json('data'))->firstWhere('key', 'accuse')['texts'];
        $texts['en']['body'] = 'Hi {prénom}, about {voyage}';
        $this->putJson('/api/email-templates/accuse', ['texts' => $texts])->assertOk();
        $this->putJson('/api/notifications/choices', ['request' => true, 'morning' => true, 'late' => false])->assertOk();

        $site = fn ($path, $data) => $this->postJson("/api/intake/$path", $data, ['X-Intake-Key' => self::KEY]);
        $r = $site('requests', ['uid' => 'site:1', 'first_name' => 'Emma', 'last_name' => 'Clarke', 'email' => 'e@example.test', 'adults' => 2, 'language' => 'en'])->assertCreated()
            ->assertJson(['acknowledgment' => ['message' => 'Hi Emma, about your next trip'], 'notify' => ['laura@get.fr']]);
        $this->postJson('/api/intake/acknowledged', ['uid' => 'site:1'])->assertUnauthorized();
        $site('acknowledged', ['uid' => 'site:1'] + $r->json('acknowledgment'))->assertOk();
        $site('acknowledged', ['uid' => 'site:1'] + $r->json('acknowledgment'))->assertOk();
        $this->assertSame(['Email envoyé : Demande bien reçue'], Exchange::pluck('subject')->all());

        $this->assertSame(['Nouvelle demande du site'], $this->titles());
        $this->travelTo('2026-12-25 11:00:00'); // 24 h plus tard : une seule notification, plus pressante
        $this->assertSame(['Demande du site sans réponse'], $this->titles());

        // On lui écrit : la relance avance, et ce n'est plus une demande sans réponse.
        $c = Contact::first();
        $this->compose($c)->assertJson(['best' => null, 'templates' => [], 'reminders' => ['default' => '2026-12-28', 'optional' => false]]);
        $this->send($c->id, ['template' => 'libre', 'remind_on' => '2026-12-28'])->assertNoContent();
        $this->assertSame('2026-12-28', TravelRequest::first()->next_follow_up_at->toDateString());
        $this->travelTo('2026-12-28 11:00:00');
        $this->assertSame(['Client à relancer'], $this->titles());
    }

    public function test_the_morning_email_follows_each_persons_choices(): void
    {
        $me = $this->actAs();
        $other = $this->actAs('anais@get.fr');
        $q = $this->quote();
        $q->travelRequest->update(['owner_id' => $me->id]);
        $f = $this->quote('Girard')->accept();
        $f->payments()->create(['amount_cents' => 99000, 'received_on' => '2026-12-24', 'method' => 'virement']);
        $this->complete($f->fresh());
        $f->fresh()->update(['owner_id' => $me->id]);
        $morning = fn () => collect($this->postJson('/api/intake/morning', [], ['X-Intake-Key' => self::KEY])->assertOk()->json('people'))->mapWithKeys(fn ($p) => [$p['email'] => array_column($p['items'], 'title')])->all();

        $this->postJson('/api/intake/morning')->assertUnauthorized();
        $this->assertSame([], $morning());
        $this->travelTo('2026-12-27 07:10:00'); // la relance est prévue plus tard dans la journée
        $this->assertSame(['laura@get.fr' => ['Devis sans réponse depuis 3 jours']], $morning());

        $me->forceFill(['email_choices' => ['morning' => false]])->save();
        $this->travelTo('2027-02-03 09:00:00');
        $this->assertSame(['laura@get.fr' => ["Solde en retard : 2\u{202F}010\u{A0}€"]], $morning());
        $this->travelTo('2027-02-04 09:00:00');
        $this->assertSame([], $morning());
    }

    public function test_the_quote_email_comes_from_its_template(): void
    {
        $this->actAs();
        $q = $this->quote(contact: ['language' => 'es']);
        $v2 = $q->newVersion();
        $this->getJson("/api/quotes/{$v2->id}")->assertJsonPath('mail.subject', 'Su presupuesto: Maroc');
        $this->getJson("/api/quotes/{$q->id}")->assertJsonPath('mail', null);
    }
}
