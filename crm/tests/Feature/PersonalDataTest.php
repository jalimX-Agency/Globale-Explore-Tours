<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Backup;
use App\Models\Contact;
use App\Models\Document;
use App\Models\Exchange;
use App\Models\NewsletterSubscriber;
use App\Models\Quote;
use App\Models\SiteMessage;
use App\Models\Task;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use App\Services\Backup\Backups;
use App\Services\Backup\Copy;
use App\Services\Backup\Snapshot;
use App\Services\DocumentStore;
use App\Services\PersonalData;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Une copie de ses données, plus d'offres, l'effacement, et les fiches gardées assez longtemps (10.3, 10.4). */
class PersonalDataTest extends TestCase
{
    use RefreshDatabase;

    private User $laura;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2027-01-10 10:00:00');
        config(['backups.key' => 'cle-de-secours-de-test-0123456789-abcdef']);
        Storage::fake('documents');
        Storage::fake('backups');
        $this->laura = User::create(['name' => 'Laura', 'email' => 'laura@example.test', 'password' => 'secret-pass-123', 'role' => Role::Direction]);
        Sanctum::actingAs($this->laura);
    }

    /** Un client dont le nom est écrit partout où il peut l'être. */
    private function client(string $name, ?string $from, ?string $to, int $total = 300000, int $paid = 300000): Contact
    {
        $c = Contact::create(['first_name' => $name, 'last_name' => 'Durandal', 'email' => strtolower($name).'@client.test', 'phone' => '06 11 00 00 '.(10 + Contact::count()), 'address' => '1 rue Durandal', 'country' => 'France', 'consent_text' => "Accord de $name", 'tags' => ["Ami de $name"]]);
        $r = $c->travelRequests()->create(['source' => 'site', 'destination' => 'Kenya', 'notes' => "$name aime la mer", 'stage' => $paid ? 'gagne' : 'nouveau', 'external_uid' => "uid-$name"]);
        $q = $r->quotes()->create(['reference' => 'GE-20270109-'.str_pad((string) $r->id, 4, '0', STR_PAD_LEFT), 'subject' => "Safari de $name Durandal", 'destination' => 'Kenya', 'program' => "Accueil de $name", 'client_name' => "$name Durandal", 'client_address' => '1 rue Durandal', 'total_cents' => $total, 'status' => 'accepte', 'sent_at' => now()]);
        $q->lines()->create(['label' => "Séjour de $name", 'quantity' => 2, 'unit_price_cents' => $total / 2]);
        Exchange::create(['exchangeable_type' => $c->getMorphClass(), 'exchangeable_id' => $c->id, 'channel' => 'note', 'subject' => 'Note', 'occurred_at' => now(), 'body' => "Note sur $name", 'user_id' => $this->laura->id]);
        SiteMessage::create(['name' => "$name Durandal", 'email' => strtoupper($name).'@client.test', 'message' => "Bonjour, $name", 'received_at' => now()]);
        NewsletterSubscriber::create(['email' => $c->email_normalized, 'token' => Str::random(48), 'asked_at' => now(), 'confirmed_at' => now()]);
        ActivityLog::record('contact.updated', $c, ['last_name' => "$name Ancien"], ['last_name' => 'Durandal']);
        if ($from) {
            $f = TripFile::create(['reference' => $q->reference, 'quote_id' => $q->id, 'travel_request_id' => $r->id, 'contact_id' => $c->id, 'circuit' => "Safari famille Durandal $name", 'departure_on' => $from, 'return_on' => $to, 'total_cents' => $total]);
            $f->travelers()->create(['first_name' => $name, 'last_name' => 'Durandal', 'birth_date' => '1980-01-01', 'passport_number' => 'PASS-'.$name, 'is_main' => true, 'contact_id' => $c->id, 'special_needs' => "Régime de $name"]);
            $other = $f->travelers()->create(['first_name' => 'Zoe', 'last_name' => 'Autre', 'birth_date' => '1981-01-01', 'passport_number' => 'PASS-ZOE']);
            if ($paid) {
                $f->payments()->create(['amount_cents' => $paid, 'received_on' => $from, 'method' => 'virement', 'note' => "Virement de $name"]);
            }
            $f->sync();
            foreach ([['billet', "Billet de $name", null], ['passeport', "Passeport de $name", $f->travelers()->first()->id], ['passeport', 'Passeport de Zoe', $other->id], ['facture', 'Facture du guide', null]] as [$type, $title, $owner]) {
                $d = Document::create(['uid' => (string) Str::uuid(), 'trip_file_id' => $f->id, 'traveler_id' => $owner, 'type' => $type, 'name' => $title, 'mime' => 'application/pdf', 'size' => strlen($title), 'parts' => 1, 'path' => Str::random(40), 'saved_at' => now()]);
                DocumentStore::putPart($d, 0, $title);
            }
        }

        return $c->fresh();
    }

    private function data(Contact $c, string $path = ''): string
    {
        return "/api/contacts/{$c->id}/personal-data$path";
    }

    private function erase(Contact $c)
    {
        return $this->postJson($this->data($c, '/erase'), ['verified' => true]);
    }

    /** Aucune table ne dit encore ce mot : une colonne oubliée, ou ajoutée plus tard, fait échouer le test. */
    private function assertForgotten(string ...$words): void
    {
        foreach (array_diff(Schema::getTableListing(Schema::getCurrentSchemaName(), false), ['migrations', 'cache', 'sessions', 'users', 'personal_access_tokens']) as $table) {
            $rows = Str::lower(json_encode(DB::table($table)->get(), JSON_UNESCAPED_UNICODE));
            foreach ($words as $w) {
                $this->assertStringNotContainsString(Str::lower($w), $rows, "« $w » est encore dans $table.");
            }
        }
    }

    public function test_only_administrators(): void
    {
        $c = $this->client('Helene', '2026-01-01', '2026-01-10');
        Sanctum::actingAs(User::create(['name' => 'Ana', 'email' => 'ana@example.test', 'password' => 'secret-pass-123', 'role' => Role::Apporteur]));
        foreach ([['GET', $this->data($c)], ['POST', $this->data($c, '/copy')], ['PUT', $this->data($c, '/offers')], ['POST', $this->data($c, '/later')], ['DELETE', $this->data($c, '/later')], ['POST', $this->data($c, '/erase')],
            ['GET', '/api/personal-data'], ['POST', '/api/personal-data/keep'], ['POST', '/api/personal-data/anonymize'], ['PUT', '/api/personal-data/durations']] as [$method, $path]) {
            $this->json($method, $path, ['verified' => true, 'refused' => true])->assertForbidden();
        }
        $this->assertSame('Helene', $c->fresh()->first_name);
    }

    public function test_the_copy_holds_everything_about_the_person_and_nothing_of_the_others(): void
    {
        $c = $this->client('Helene', '2026-01-01', '2026-01-10');
        $this->postJson($this->data($c, '/copy'))->assertUnprocessable();
        $this->assertSame(0, ActivityLog::where('action', 'contact.exported')->count());

        $res = $this->postJson($this->data($c, '/copy'), ['verified' => true])->assertOk();
        $said = json_encode($res->json('sheets'), JSON_UNESCAPED_UNICODE);
        foreach (['helene@client.test', 'PASS-Helene', 'Note sur Helene', 'Bonjour, Helene', 'aime la mer', 'inscription confirmée', 'Virement de Helene', 'Zoe Autre', 'Régime de Helene', 'Accord de Helene'] as $known) {
            $this->assertStringContainsString($known, $said);
        }
        $this->assertStringNotContainsString('PASS-ZOE', $said);
        $this->assertStringNotContainsString('Laura', $said);
        $this->assertSame(['Billet de Helene', 'Passeport de Helene'], array_map(fn ($d) => Str::between($d['name'], ' ', '.pdf'), $res->json('documents')));
        $this->assertStringStartsWith('%PDF', base64_decode($res->json('pdf')));
        $this->assertSame(1, ActivityLog::where('action', 'contact.exported')->count());
    }

    public function test_no_more_offers_also_ends_the_newsletter(): void
    {
        $c = $this->client('Helene', null, null, paid: 0);
        $this->putJson($this->data($c, '/offers'), ['refused' => true])->assertNoContent();
        $this->getJson("/api/contacts/{$c->id}")->assertOk()->assertJsonPath('opted_out', true)->assertJsonPath('opted_out_at', now()->toIso8601String());
        $this->assertSame('unsubscribed', NewsletterSubscriber::firstWhere('email', 'helene@client.test')->status());
        // Revenir en arrière ne réinscrit personne.
        $this->putJson($this->data($c, '/offers'), ['refused' => false])->assertNoContent();
        $this->assertFalse($c->fresh()->opted_out);
        $this->assertSame('unsubscribed', NewsletterSubscriber::firstWhere('email', 'helene@client.test')->status());
        $this->assertSame(['contact.offers_refused', 'contact.offers_allowed'], ActivityLog::where('action', 'like', 'contact.offers%')->oldest('id')->pluck('action')->all());
    }

    public function test_a_trip_ahead_or_money_owed_comes_first_and_a_reminder_follows(): void
    {
        $c = $this->client('Omar', '2027-02-20', '2027-02-25', paid: 100000);
        $this->getJson($this->data($c))->assertOk()->assertJsonPath('blocking.0.code', 'ahead')->assertJsonPath('blocking.0.amount_cents', 200000)->assertJsonPath('remind_on', '2027-02-26');
        $this->erase($c)->assertConflict();
        $this->postJson($this->data($c, '/later'))->assertOk()->assertExactJson(['remind_on' => '2027-02-26']);
        $this->postJson($this->data($c, '/later'))->assertOk();
        $this->assertSame(1, Task::count());
        $this->getJson("/api/contacts/{$c->id}")->assertJsonPath('erasure.possible', false)->assertJsonPath('erasure.asked_at', now()->toIso8601String());

        $this->travelTo('2027-02-26 10:00:00');
        $note = collect($this->getJson('/api/notifications')->json('data'))->firstWhere('kind', 'task');
        $this->assertSame(['Effacer les données de Omar Durandal', null, 'contact'], [$note['title'], $note['action'], $note['target']['type']]);
        // Rentré, mais il doit encore 2 000 €.
        $this->getJson($this->data($c))->assertJsonPath('blocking.0.code', 'owed')->assertJsonPath('remind_on', '2027-03-28');
        $c->tripFiles()->first()->payments()->create(['amount_cents' => 200000, 'received_on' => '2027-02-26', 'method' => 'virement']);
        $c->tripFiles()->first()->sync();
        $this->getJson("/api/contacts/{$c->id}")->assertJsonPath('erasure.possible', true);
        $this->deleteJson($this->data($c, '/later'))->assertNoContent();
        $this->assertSame(0, Task::count());
        $this->postJson($this->data($c, '/later'))->assertUnprocessable();
        $this->erase($c)->assertOk()->assertExactJson(['result' => 'anonymized']);
    }

    public function test_a_refund_still_to_pay_also_waits(): void
    {
        $c = $this->client('Omar', '2026-12-01', '2026-12-10');
        $f = $c->tripFiles()->first();
        $f->forceFill(['cancelled_on' => '2026-11-20', 'refund_cents' => 50000, 'cancel_reason' => 'Omar est malade'])->save();
        $f->sync();
        $this->getJson($this->data($c))->assertJsonPath('blocking.0.code', 'refund');
        $this->erase($c)->assertConflict();
        $f->update(['refunded_on' => '2027-01-05']);
        $this->erase($c)->assertOk();
        $this->assertForgotten('Omar', 'Durandal');
    }

    public function test_a_prospect_leaves_nothing_behind(): void
    {
        $c = $this->client('Lina', null, null, paid: 0);
        $this->postJson($this->data($c, '/erase'))->assertUnprocessable();
        $this->erase($c)->assertOk()->assertExactJson(['result' => 'erased']);
        $this->assertForgotten('Lina', 'Durandal');
        $this->assertSame([0, 0, 0, 0], [Contact::count(), TravelRequest::count(), Quote::count(), NewsletterSubscriber::count()]);
        $this->assertStringContainsString('a effacé toutes les données du client ', implode('', $this->getJson('/api/journal')->json('data.0.text')));
    }

    public function test_a_client_keeps_trips_and_amounts_without_a_name(): void
    {
        $c = $this->client('Helene', '2026-01-01', '2026-01-10');
        $lost = $c->travelRequests()->create(['source' => 'site', 'destination' => 'Japon', 'stage' => 'perdu', 'lost_reason' => 'Helene préfère attendre']);
        $lost->quotes()->create(['subject' => 'Japon de Helene', 'total_cents' => 100]);
        $sales = $this->getJson('/api/reports?from=2026-01-01&to=2027-01-10')->json();
        $paths = Document::pluck('path');

        $this->getJson($this->data($c))->assertJsonPath('blocking', [])->assertJsonPath('kept_trips', 1)->assertJsonPath('kept_cents', 300000)->assertJsonPath('papers', 1);
        $this->erase($c)->assertOk()->assertExactJson(['result' => 'anonymized']);
        $this->assertForgotten('Helene', 'Durandal', 'Zoe');
        foreach ($paths as $p) {
            Storage::disk('documents')->assertMissing("$p/0");
        }

        $f = TripFile::firstOrFail();
        $this->assertSame([300000, 300000, 'Kenya', 'termine', 2, 1], [$f->total_cents, $f->paid_cents, $f->circuit, $f->status->value, $f->travelers()->count(), $f->payments()->count()]);
        $this->assertSame([1, 1, 300000], [TravelRequest::count(), Quote::count(), (int) Quote::first()->lines()->get()->sum(fn ($l) => $l->totalCents())]);
        $after = $this->getJson('/api/reports?from=2026-01-01&to=2027-01-10')->json();
        foreach (['sales', 'paid_cents', 'total_cents', 'sold_cents'] as $k) {
            $this->assertSame(data_get($sales, $k), data_get($after, $k));
        }

        $this->getJson("/api/contacts/{$c->id}")->assertOk()->assertJsonPath('last_name', 'Client anonymisé n° '.$c->id)->assertJsonPath('email', null)->assertJsonPath('country', 'France');
        $this->getJson('/api/contacts')->assertJsonPath('meta.total', 0);
        $this->getJson('/api/contacts?filter=archives')->assertJsonPath('meta.total', 0);
        // Plus rien ne s'écrit sur lui.
        $this->patchJson("/api/contacts/{$c->id}", ['last_name' => 'Durandal'])->assertForbidden();
        $this->postJson("/api/trip-files/{$f->id}/travelers", ['first_name' => 'Helene', 'last_name' => 'D'])->assertForbidden();
        $this->postJson('/api/contacts/bulk', ['ids' => [$c->id], 'action' => 'restore'])->assertUnprocessable();
        $this->postJson('/api/contacts/bulk', ['ids' => [$c->id], 'action' => 'delete'])->assertJsonPath('done', 0);
        $this->erase($c)->assertUnprocessable();
        $this->getJson($this->data($c))->assertUnprocessable();
        $this->getJson("/api/trip-files/{$f->id}")->assertOk()->assertJsonPath('contact.anonymized', true);
        $this->get('/api/quotes/'.Quote::first()->id.'/pdf')->assertOk();
    }

    public function test_no_backup_brings_them_back(): void
    {
        $gone = $this->client('Lina', null, null, paid: 0);
        $kept = $this->client('Helene', '2026-01-01', '2026-01-10');
        $plain = $this->client('Paul', null, null, paid: 0);
        $paths = Document::pluck('path');
        $b = Backups::start(Backup::NIGHT);
        for ($i = 0; $i < 10 && $b->state === 'en_cours'; $i++) {
            $b = Backups::advance($b);
        }
        $this->travel(1)->hours();
        $this->erase($gone)->assertOk();
        $this->erase($kept)->assertOk();
        $this->postJson('/api/contacts/bulk', ['ids' => [$plain->id], 'action' => 'delete'])->assertOk();
        // Un client supprimé par erreur se reprend ; une personne qui a demandé l'effacement, non.
        $this->assertSame([$plain->id], Backups::erased()->pluck('id')->all());
        $this->assertSame(['Paul Durandal'], array_column(Snapshot::losses(Copy::of($b))['erased'], 'name'));

        Snapshot::restore(Copy::of($b));
        $this->assertNotNull(Contact::find($plain->id));
        $this->assertNull(Contact::find($gone->id));
        $this->assertNotNull(Contact::find($kept->id)->anonymized_at);
        $this->assertForgotten('Lina', 'Helene');
        $this->assertSame(300000, TripFile::firstWhere('contact_id', $kept->id)->paid_cents);
        $this->assertSame(1, ActivityLog::where('action', 'contact.anonymized')->count());
        $this->assertCount(4, $paths);
    }

    public function test_the_list_shows_who_was_kept_long_enough(): void
    {
        $old = $this->client('Marc', null, null, paid: 0);
        $spoke = $this->client('Julie', null, null, paid: 0);
        $past = $this->client('Petit', '2021-04-10', '2021-04-19');
        $recent = $this->client('Alice', '2023-04-10', '2023-04-19');
        $debt = $this->client('Dette', '2020-04-10', '2020-04-19', paid: 100000);
        $back = $this->client('Retour', '2020-04-10', '2020-04-19');
        DB::table('contacts')->update(['created_at' => '2020-01-01']);
        DB::table('travel_requests')->update(['created_at' => '2020-01-01']);
        // La note d'aujourd'hui n'est pas un échange ; un email d'il y a un an, si.
        Exchange::create(['exchangeable_type' => $spoke->getMorphClass(), 'exchangeable_id' => $spoke->id, 'channel' => 'email', 'occurred_at' => '2026-01-10', 'body' => 'Bonjour']);
        $back->travelRequests()->create(['source' => 'site', 'destination' => 'Japon']);

        $list = $this->getJson('/api/personal-data')->assertOk()->assertJsonPath('meta.total', 2)->assertJsonPath('durations', ['prospect' => 3, 'client' => 5]);
        $this->assertSame([[$old->id, false, 3, '2020-01-01'], [$past->id, true, 5, '2021-04-19']], array_map(fn ($r) => [$r['id'], $r['client'], $r['years'], $r['since']], $list->json('data')));
        $this->assertSame('2 fiches gardées assez longtemps', collect($this->getJson('/api/notifications')->json('data'))->firstWhere('kind', 'retention')['title']);

        // Une durée plus courte en montre davantage.
        $this->putJson('/api/personal-data/durations', ['prospect' => 3, 'client' => 4])->assertUnprocessable();
        $this->putJson('/api/personal-data/durations', ['prospect' => 3, 'client' => 3])->assertOk()->assertExactJson(['durations' => ['prospect' => 3, 'client' => 3], 'due' => 3]);
        $this->getJson('/api/personal-data')->assertJsonPath('data.2.id', $recent->id);

        $this->postJson('/api/personal-data/keep', ['ids' => [$recent->id], 'why' => 'Parce que'])->assertUnprocessable();
        $this->postJson('/api/personal-data/keep', ['ids' => [$recent->id], 'why' => PersonalData::KEEP[1]])->assertOk()->assertExactJson(['done' => 1]);
        $this->getJson('/api/personal-data')->assertJsonPath('meta.total', 2)->assertJsonPath('handled.data.0.why', PersonalData::KEEP[1])->assertJsonPath('handled.data.0.until', '2028-01-10');

        // Celui à qui l'on vient d'écrire n'est plus dans la liste : il reste.
        $this->postJson('/api/personal-data/anonymize', ['ids' => [$old->id, $past->id, $spoke->id]])->assertOk()->assertExactJson(['done' => 2, 'left' => 1]);
        $this->assertNull(Contact::find($old->id));
        $this->assertNotNull($past->fresh()->anonymized_at);
        $this->assertSame('Julie', $spoke->fresh()->first_name);
        $this->assertForgotten('Marc', 'Petit');
        $this->assertSame(0, $this->getJson('/api/personal-data')->json('meta.total'));
        $this->assertNull(collect($this->getJson('/api/notifications')->json('data'))->firstWhere('kind', 'retention'));

        $this->travelTo('2028-01-11 10:00:00');
        $this->assertContains($recent->id, PersonalData::due()->pluck('id')->all());
        $this->assertNotContains($debt->id, PersonalData::due()->pluck('id')->all());
    }
}
