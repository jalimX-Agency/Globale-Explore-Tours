<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Backup;
use App\Models\Contact;
use App\Models\Document;
use App\Models\Exchange;
use App\Models\Setting;
use App\Models\TripFile;
use App\Models\User;
use App\Services\Backup\Backups;
use App\Services\Backup\Copy;
use App\Services\Backup\Sealed;
use App\Services\Backup\Snapshot;
use App\Services\DocumentStore;
use App\Services\ReferenceGenerator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Copier, essayer, retrouver un client, revenir à une date, et repartir d'un CRM vide. */
class BackupTest extends TestCase
{
    use RefreshDatabase;

    private const PASS = 'secret-pass-123';

    private const KEY = 'cle-de-secours-de-test-0123456789-abcdef';

    private const INTAKE = 'test-intake-key-test-intake-key-0123';

    private User $karim;

    private string $token;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2027-01-10 10:00:00');
        config(['services.intake.key' => self::INTAKE, 'backups.key' => self::KEY]);
        Storage::fake('documents');
        Storage::fake('backups');
        $this->karim = $this->person('Karim', Role::TechAdmin);
        $this->token = $this->karim->createToken('Test')->plainTextToken;
        Setting::create(['key' => Backups::KEY_CHECKED, 'value' => Sealed::print().'|2027-01-02T10:00:00+01:00']);
    }

    private function person(string $name, Role $role = Role::Direction): User
    {
        return User::create(['name' => $name, 'email' => strtolower($name).'@example.test', 'password' => self::PASS, 'role' => $role])->fresh();
    }

    private function as(?string $token, string $method, string $path, array $body = []): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->json($method, '/api'.$path, $body, $token ? ['Authorization' => "Bearer $token"] : ['X-Intake-Key' => self::INTAKE]);
    }

    private function client(string $name, int $paid = 0): Contact
    {
        $c = Contact::create(['first_name' => $name, 'last_name' => 'Exemple', 'email' => strtolower($name).'@client.test']);
        $r = $c->travelRequests()->create(['source' => 'autre', 'destination' => 'Kenya']);
        $q = $r->quotes()->create(['reference' => 'GE-20270109-'.str_pad((string) $r->id, 4, '0', STR_PAD_LEFT), 'subject' => 'Safari', 'total_cents' => 300000]);
        $q->lines()->create(['label' => 'Séjour', 'quantity' => 1, 'unit_price_cents' => 300000]);
        $f = TripFile::create(['reference' => $q->reference, 'quote_id' => $q->id, 'travel_request_id' => $r->id, 'contact_id' => $c->id, 'circuit' => 'Kenya', 'total_cents' => 300000]);
        $f->travelers()->create(['first_name' => $name, 'last_name' => 'Exemple', 'passport_number' => 'AB123']);
        if ($paid) {
            $f->payments()->create(['amount_cents' => $paid, 'received_on' => '2027-01-05', 'method' => 'virement']);
            $f->sync();
        }
        $this->document($f, "Billet de $name");
        Exchange::create(['exchangeable_type' => $c->getMorphClass(), 'exchangeable_id' => $c->id, 'channel' => 'note', 'occurred_at' => now(), 'body' => "Note sur $name"]);

        return $c;
    }

    private function document(TripFile $f, string $text): Document
    {
        $d = Document::create(['uid' => (string) Str::uuid(), 'trip_file_id' => $f->id, 'type' => 'billet', 'name' => 'Billet', 'mime' => 'application/pdf', 'size' => strlen($text), 'parts' => 1, 'path' => Str::random(40), 'saved_at' => now()]);
        DocumentStore::putPart($d, 0, $text);

        return $d;
    }

    private function copy(string $kind = Backup::NIGHT): Backup
    {
        $b = Backups::start($kind);
        for ($i = 0; $i < 10 && $b->state === 'en_cours'; $i++) {
            $b = Backups::advance($b);
        }

        return $b;
    }

    private function goBack(Backup $to, array $without = []): TestResponse
    {
        $this->as($this->token, 'POST', "/backups/{$to->id}/return", ['password' => self::PASS, 'without' => $without])->assertOk();
        for ($i = 0; $i < 10; $i++) {
            $res = $this->as($this->token, 'POST', '/backups/return');
            if ($res->status() !== 200 || $res->json('step') === 'done') {
                break;
            }
        }

        return $res;
    }

    public function test_only_the_technical_administrator_runs_backups_and_the_direction_sees_the_state(): void
    {
        $laura = $this->person('Laura')->createToken('Test')->plainTextToken;
        $sam = $this->person('Sam', Role::Apporteur)->createToken('Test')->plainTextToken;
        $b = $this->copy();
        foreach ([['GET', '/backups'], ['POST', '/backups'], ['GET', '/backups/erased'], ['POST', '/backups/recover'], ['POST', "/backups/{$b->id}/return"], ['POST', '/backups/return'],
            ['GET', "/backups/{$b->id}/file"], ['GET', "/backups/{$b->id}/losses"], ['POST', "/backups/{$b->id}/trial"], ['POST', '/backups/key'], ['GET', '/backups/sheet']] as [$method, $path]) {
            $this->as($laura, $method, $path)->assertForbidden();
            $this->as($sam, $method, $path)->assertForbidden();
        }
        $this->as($laura, 'GET', '/backups/status')->assertOk()->assertJson(['health' => 'ok', 'keepers' => ['Karim']]);
        $this->as($sam, 'GET', '/backups/status')->assertForbidden();
        $this->as($this->token, 'GET', '/backups')->assertOk()->assertJsonPath('copies.0.counts.clients', 0);
    }

    public function test_a_copy_is_complete_encrypted_and_passes_its_trial(): void
    {
        $this->client('Paul', 90000);
        $b = $this->copy();
        $this->assertSame('complete', $b->state);
        $this->assertSame(['clients' => 1, 'trips' => 1, 'documents' => 1], $b->counts);
        foreach (Storage::disk('backups')->allFiles() as $f) {
            $raw = Storage::disk('backups')->get($f);
            $this->assertStringNotContainsString('Exemple', $raw);
            $this->assertStringNotContainsString('Billet', $raw);
        }
        $this->as($this->token, 'POST', "/backups/{$b->id}/trial")->assertExactJson(['ok' => true]);
        $this->assertSame(1, Contact::count()); // l'essai se fait à part

        Storage::disk('backups')->delete(Backup::filePath($b->documents[0][0], 0));
        $this->as($this->token, 'POST', "/backups/{$b->id}/trial")->assertExactJson(['ok' => false]);
    }

    public function test_a_damaged_or_cut_file_or_a_wrong_key_never_opens(): void
    {
        $this->client('Paul');
        $b = $this->copy();
        $raw = Storage::disk('backups')->get($b->dataPath());
        $opens = function (string $bytes) use ($b): bool {
            Storage::disk('backups')->put($b->dataPath(), $bytes);
            try {
                Copy::of($b);

                return true;
            } catch (\RuntimeException) {
                return false;
            }
        };
        $this->assertTrue($opens($raw));
        $this->assertFalse($opens(substr($raw, 0, -1)));
        $this->assertFalse($opens(substr_replace($raw, chr(ord($raw[200]) ^ 1), 200, 1)));
        config(['backups.key' => str_repeat('z', 40)]);
        $this->assertFalse($opens($raw));
        $this->as($this->token, 'POST', "/backups/{$b->id}/trial")->assertUnprocessable();
    }

    public function test_large_files_are_cut_in_blocks_and_come_back_the_same(): void
    {
        foreach ([0, 1, 1048576, 1048577, 2500000] as $size) {
            [$a, $s, $o] = [Copy::temp(), Copy::temp(), Copy::temp()];
            file_put_contents($a, $size ? random_bytes($size) : '');
            Sealed::file($a, $s);
            Sealed::openFile($s, $o);
            $this->assertSame(hash_file('sha256', $a), hash_file('sha256', $o), "$size");
            array_map('unlink', [$a, $s, $o]);
        }
    }

    public function test_a_copy_that_fails_three_times_says_so_and_warns_the_administrators(): void
    {
        $this->person('Laura');
        $this->client('Paul');
        $this->copy();
        $this->travel(1)->days();
        $this->client('Zoe');
        Storage::disk('backups')->deleteDirectory('files');
        Storage::disk('backups')->put('files', 'x'); // le stockage refuse les documents
        $res = $this->as(null, 'POST', '/intake/backup', ['new' => true])->assertOk();
        for ($i = 0; $i < 6 && $res->json('state') === 'en_cours'; $i++) {
            $res = $this->as(null, 'POST', '/intake/backup', ['id' => $res->json('id')]);
        }
        $res->assertJson(['state' => 'echouee', 'alert' => ['copied' => false, 'why' => 'Un document n\'a pas pu être copié.', 'to' => ['karim@example.test', 'laura@example.test']]]);
        $this->as($this->token, 'GET', '/backups')->assertJson(['health' => 'failed']);
        $this->assertNull(Backups::missed()); // déjà dit cette nuit
    }

    public function test_a_lost_file_never_stops_the_copies_and_is_told_once(): void
    {
        $this->client('Paul');
        $this->client('Zoe');
        $lost = Document::latest('id')->first();
        Storage::disk('documents')->delete($lost->path.'/0');
        $night = function () {
            $res = $this->as(null, 'POST', '/intake/backup', ['new' => true]);
            while ($res->json('state') === 'en_cours') {
                $res = $this->as(null, 'POST', '/intake/backup', ['id' => $res->json('id')]);
            }

            return $res->assertJsonPath('state', 'complete');
        };
        $night()->assertJsonPath('alert.copied', true)->assertJsonPath('alert.why', 'La copie est faite, mais il manque le fichier de 1 document dans le CRM.');
        $this->assertTrue(Backups::last()->test_ok);
        $this->as($this->token, 'GET', '/backups')->assertJsonPath('copies.0.lost', ["Billet ({$lost->tripFile->reference})"]);
        $this->travel(1)->days();
        $night()->assertJsonPath('alert', null);
    }

    public function test_the_night_copy_tries_a_return_once_a_month_and_a_missed_night_shows_in_the_morning(): void
    {
        $this->client('Paul');
        $night = function () {
            $res = $this->as(null, 'POST', '/intake/backup', ['new' => true]);
            while ($res->json('state') === 'en_cours') {
                $res = $this->as(null, 'POST', '/intake/backup', ['id' => $res->json('id')]);
            }

            return Backup::findOrFail($res->json('id'));
        };
        $this->assertTrue($night()->test_ok);
        $this->travel(1)->days();
        $this->assertNull($night()->test_ok);
        $this->as(null, 'POST', '/intake/morning')->assertOk()->assertJsonPath('backup', null);
        $this->travel(28)->hours();
        $this->as(null, 'POST', '/intake/morning')->assertOk()->assertJsonPath('backup.to', ['karim@example.test']);
        $this->travel(1)->months();
        $this->assertTrue($night()->test_ok);
    }

    public function test_old_copies_leave_alone_with_the_documents_nothing_uses_any_more_but_never_the_last_one(): void
    {
        $paul = $this->client('Paul');
        $zoe = $this->client('Zoe');
        $first = $this->copy();
        $this->travel(5)->days();
        $gone = $first->documents[0][0];
        $this->as($this->token, 'POST', '/contacts/bulk', ['ids' => [$paul->id], 'action' => 'delete']);
        $this->assertNull(Contact::find($paul->id));
        $second = $this->copy();
        $this->travel(26)->days();
        $third = $this->copy();
        $this->assertNull(Backup::find($first->id));
        $this->assertNotNull(Backup::find($second->id));
        Storage::disk('backups')->assertMissing([$first->dataPath(), Backup::filePath($gone, 0)]);
        Storage::disk('backups')->assertExists([$second->dataPath(), Backup::filePath($second->documents[0][0], 0)]);
        $this->travel(90)->days();
        Storage::shouldReceive('disk')->never();
        $this->assertSame($third->id, Backups::last()->id);
    }

    public function test_an_erased_client_comes_back_alone_with_everything_and_can_leave_again(): void
    {
        $paul = $this->client('Paul');
        $zoe = $this->client('Zoe');
        $text = 'Billet de Paul';
        $this->copy();
        $this->travel(1)->hours();
        $this->as($this->token, 'POST', '/contacts/bulk', ['ids' => [$paul->id], 'action' => 'delete'])->assertOk();
        $this->assertSame(1, Contact::count());
        $this->travel(1)->hours();
        $zoe->update(['first_name' => 'Zoé']);

        $list = $this->as($this->token, 'GET', '/backups/erased')->assertOk()->json('data');
        $this->assertCount(1, $list);
        $this->assertSame(['Paul Exemple', 1, 1, 1, 1, 'Karim'], [$list[0]['name'], $list[0]['requests'], $list[0]['quotes'], $list[0]['trips'], $list[0]['documents'], $list[0]['by']]);

        $this->as($this->token, 'POST', '/backups/recover', ['clients' => [['id' => $paul->id, 'copy' => $list[0]['copy']]]])->assertOk()->assertExactJson(['ids' => [$paul->id]]);
        $back = Contact::findOrFail($paul->id);
        $f = $back->tripFiles()->firstOrFail();
        $this->assertSame('AB123', $f->travelers()->first()->passport_number);
        $this->assertSame($text, DocumentStore::part($f->documents()->first(), 0));
        $this->assertSame('Note sur Paul', Exchange::whereMorphedTo('exchangeable', $back)->first()->body);
        $this->assertSame(1, $back->travelRequests()->first()->quotes()->first()->lines()->count());
        $this->assertSame('Zoé', $zoe->fresh()->first_name);
        $this->as($this->token, 'GET', '/backups/erased')->assertJsonCount(0, 'data');
        $this->as($this->token, 'POST', '/backups/recover', ['clients' => [['id' => $paul->id, 'copy' => $list[0]['copy']]]])->assertUnprocessable();
        $this->as($this->token, 'POST', '/contacts/bulk', ['ids' => [$paul->id], 'action' => 'delete'])->assertOk();
        $this->assertNull(Contact::find($paul->id));
    }

    public function test_going_back_restores_the_work_but_not_accesses_bank_account_or_opt_outs(): void
    {
        $laura = $this->person('Laura');
        $sam = $this->person('Sam', Role::Apporteur);
        Apporteur::create(['name' => 'Sam', 'user_id' => $sam->id, 'email' => $sam->email]);
        $lauraToken = $laura->createToken('Test')->plainTextToken;
        $paul = $this->client('Paul');
        $zoe = $this->client('Zoe', 90000);
        Setting::create(['key' => 'compte_bancaire', 'value' => 'ancien']);
        $copy = $this->copy();

        $this->travel(1)->days();
        $laura->forceFill(['password' => 'nouveau-mot-de-passe', 'active' => false])->save();
        $sam->forceFill(['active' => false])->save();
        Setting::where('key', 'compte_bancaire')->update(['value' => 'nouveau']);
        $zoe->update(['opted_out' => true, 'first_name' => 'Changée']);
        $this->as($this->token, 'POST', '/contacts/bulk', ['ids' => [$paul->id], 'action' => 'delete']);
        $new = $this->client('Nora');
        $doc = $new->tripFiles()->first()->documents()->first();
        TripFile::query()->where('contact_id', $new->id)->update(['reference' => 'GE-20270111-0007']);

        $loss = $this->as($this->token, 'GET', "/backups/{$copy->id}/losses")->assertOk();
        $loss->assertJsonPath('lost.clients', 1)->assertJsonPath('lost.trips', 1)->assertJsonPath('lost.documents', 1)->assertJsonPath('erased.0.name', 'Paul Exemple');
        $this->as($this->token, 'POST', "/backups/{$copy->id}/return", ['password' => 'faux'])->assertUnprocessable();
        $this->goBack($copy, [$paul->id])->assertOk()->assertExactJson(['step' => 'done']);

        $this->assertSame(['Zoe'], Contact::pluck('first_name')->all());
        $this->assertTrue($zoe->fresh()->opted_out);
        $this->assertSame(90000, $zoe->tripFiles()->first()->paid_cents);
        $this->assertFalse($laura->fresh()->active);
        $this->assertFalse($sam->fresh()->apporteur->active);
        $this->assertTrue(\Hash::check('nouveau-mot-de-passe', $laura->fresh()->password));
        $this->assertSame('nouveau', Setting::read('compte_bancaire'));
        $this->assertSame('GE-20270111-0008', ReferenceGenerator::next());
        $this->assertTrue(ActivityLog::where('action', 'contact.deleted')->exists());
        Storage::disk('documents')->assertMissing($doc->path.'/0');
        $this->as($lauraToken, 'GET', '/me')->assertUnauthorized();
        $this->as($this->token, 'GET', '/me')->assertOk();

        // Et retour à avant : le travail de Nora est de nouveau là, fichiers compris.
        $returned = $this->as($this->token, 'GET', '/backups')->json('returned');
        $undo = Backup::findOrFail($returned['before']);
        $erased = $this->as($this->token, 'GET', "/backups/{$undo->id}/losses")->assertOk()->json('erased');
        $this->assertSame([], $erased); // Nora n'a pas été effacée : elle a disparu avec le retour
        $this->goBack($undo, array_column($erased, 'id'))->assertExactJson(['step' => 'done']);
        $this->assertSame(['Changée', 'Nora'], Contact::orderBy('id')->pluck('first_name')->all());
        $this->assertSame('Billet de Nora', DocumentStore::part(Contact::find($new->id)->tripFiles()->first()->documents()->first(), 0));
        $this->as($this->token, 'GET', '/backups')->assertJsonPath('returned', null);
    }

    public function test_nothing_enters_during_a_return_and_a_failed_one_changes_nothing(): void
    {
        $this->client('Paul');
        $copy = $this->copy();
        $this->travel(1)->hours();
        $this->client('Nora');
        $this->as($this->token, 'POST', "/backups/{$copy->id}/return", ['password' => self::PASS])->assertOk();
        $this->as(null, 'POST', '/intake/requests', [])->assertStatus(503);
        $this->as(null, 'POST', '/auth/login', ['email' => 'karim@example.test', 'password' => self::PASS])->assertStatus(503);

        Storage::disk('backups')->put($copy->dataPath(), 'abîmé');
        do {
            $res = $this->as($this->token, 'POST', '/backups/return');
        } while ($res->status() === 200);
        $res->assertUnprocessable()->assertJsonPath('message', "Le retour n'a pas abouti. Rien n'a changé dans le CRM.");
        $this->assertSame(2, Contact::count());
        $this->assertNull(Backups::returning());
        $this->as($this->token, 'POST', '/backups/return')->assertConflict();
    }

    public function test_the_key_is_checked_before_the_first_copy_and_again_when_it_changes(): void
    {
        Setting::query()->delete();
        $this->as($this->token, 'POST', '/backups')->assertUnprocessable();
        $this->as($this->token, 'POST', '/backups/key', ['key' => 'fausse'])->assertJsonValidationErrorFor('key');
        $this->as($this->token, 'POST', '/backups/key', ['key' => ' '.self::KEY."\n"])->assertOk();
        $this->as($this->token, 'POST', '/backups')->assertOk()->assertJsonPath('state', 'en_cours');
        config(['backups.key' => str_repeat('n', 40)]);
        $this->as($this->token, 'GET', '/backups')->assertJsonPath('key_checked_at', null);
    }

    public function test_an_empty_crm_is_rebuilt_from_the_storage_or_from_a_downloaded_file(): void
    {
        $this->client('Paul', 90000);
        $b = $this->copy();
        $tar = Copy::temp();
        file_put_contents($tar, $this->as($this->token, 'GET', "/backups/{$b->id}/file")->assertOk()->streamedContent());

        $lose = function () {
            DB::table('trip_payments')->delete();
            Contact::query()->delete();
            Backup::query()->delete();
            User::query()->delete();
            Storage::fake('documents');
            $this->person('Administrateur');
        };
        $whole = function () {
            $this->assertSame(['Karim'], User::pluck('name')->all());
            $f = Contact::sole()->tripFiles()->sole();
            $this->assertSame([90000, 'AB123'], [$f->paid_cents, $f->travelers()->sole()->passport_number]);
            $this->assertSame('Billet de Paul', DocumentStore::part($f->documents()->sole(), 0));
        };
        $lose();
        $this->artisan('crm:restore', ['--force' => true])->assertSuccessful();
        $whole();
        $lose();
        Storage::fake('backups');
        $this->artisan('crm:restore', ['--file' => $tar, '--force' => true])->assertSuccessful();
        $whole();

        $key = config('app.key');
        config(['app.key' => 'base64:'.base64_encode(random_bytes(32))]);
        $this->artisan('crm:restore', ['--file' => $tar, '--force' => true])->expectsOutputToContain($key)->assertFailed();
        unlink($tar);
    }

    public function test_every_table_is_either_copied_or_left_out_on_purpose(): void
    {
        Backups::start(Backup::NIGHT);
        $plain = Copy::temp();
        Snapshot::write($plain);
        $header = json_decode(gzgets($in = gzopen($plain, 'rb')), true);
        gzclose($in);
        unlink($plain);
        $this->assertArrayNotHasKey('backups', $header['tables']);
        $this->assertArrayNotHasKey('personal_access_tokens', $header['tables']);
        foreach (['users', 'contacts', 'quotes', 'trip_files', 'trip_payments', 'documents', 'partners', 'commission_payouts', 'settings', 'activity_logs', 'newsletter_subscribers'] as $t) {
            $this->assertArrayHasKey($t, $header['tables']);
        }
        $this->as($this->token, 'GET', '/backups/sheet')->assertOk();
    }
}
