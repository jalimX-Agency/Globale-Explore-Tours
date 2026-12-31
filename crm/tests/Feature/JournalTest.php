<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Backup;
use App\Models\Contact;
use App\Models\Quote;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use App\Services\Journal;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class JournalTest extends TestCase
{
    use RefreshDatabase;

    private User $laura;

    private User $karim;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-30 10:00:00');
        $this->laura = $this->user('Laura', Role::Direction);
        $this->karim = $this->user('Karim', Role::TechAdmin);
        Sanctum::actingAs($this->laura);
    }

    private function user(string $name, Role $role): User
    {
        return User::create(['name' => $name, 'email' => strtolower($name).'@get.fr', 'password' => 'secret-pass-123', 'role' => $role])->fresh();
    }

    private function apporteur(string $name = 'Anaïs'): Apporteur
    {
        $u = $this->user($name, Role::Apporteur);

        return Apporteur::create(['name' => $name, 'email' => $u->email, 'user_id' => $u->id]);
    }

    private function contact(string $first = 'Claire', string $last = 'Dubois', array $more = []): Contact
    {
        return Contact::create($more + ['first_name' => $first, 'last_name' => $last, 'email' => uniqid().'@example.test', 'phone' => '06 12 34 56 78', 'country' => 'France']);
    }

    private function trip(Contact $c, string $reference = 'GE-2026-0003', array $more = []): TripFile
    {
        $f = TripFile::create($more + ['reference' => $reference, 'contact_id' => $c->id, 'apporteur_id' => $c->apporteur_id, 'circuit' => 'Maroc, désert', 'departure_on' => '2027-06-01', 'return_on' => '2027-06-10', 'total_cents' => 200000]);
        $f->sync();

        return $f->fresh();
    }

    private function said(array $line): string
    {
        return $line['by'].' '.implode('', $line['text']);
    }

    // ---- Le journal ---------------------------------------------------------------------------------------------

    public function test_a_line_says_who_did_what_with_before_and_after(): void
    {
        $c = $this->contact();
        $this->patchJson("/api/contacts/$c->id", ['phone' => '06 99 99 99 99', 'last_name' => 'Dubois'])->assertOk();

        $line = $this->getJson('/api/journal')->assertOk()->json('data.0');
        $this->assertSame('Laura a modifié la fiche de Claire Dubois', $this->said($line));
        $this->assertSame([['Téléphone', '06 12 34 56 78', '06 99 99 99 99']], $line['changes']);
        $this->assertSame(['type' => 'contact', 'id' => $c->id], $line['link']);
    }

    public function test_every_logged_action_has_a_sentence(): void
    {
        $known = array_keys((new \ReflectionClassConstant(Journal::class, 'ACTIONS'))->getValue());
        $used = [];
        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(app_path())) as $file) {
            if ($file->isFile() && $file->getFilename() !== 'Journal.php') {
                preg_match_all("/'((?:contact|request|quote|trip|payment|traveler|document|commission|partner|apporteur|user|bank_account|email_template|backup|newsletter|message|report|journal|figures)\.(?!required)[a-z_]+)'/", file_get_contents($file->getPathname()), $m);
                $used = [...$used, ...$m[1]];
            }
        }
        $this->assertSame([], array_values(array_diff(array_unique($used), $known)));
    }

    public function test_apporteurs_never_open_it_and_nobody_changes_it(): void
    {
        $a = $this->apporteur();
        Sanctum::actingAs($a->user);
        $this->getJson('/api/journal')->assertForbidden();
        $this->postJson('/api/journal/export')->assertForbidden();

        Sanctum::actingAs($this->karim);
        $this->getJson('/api/journal')->assertOk();
        $this->deleteJson('/api/journal')->assertStatus(405);
        $this->expectException(\DomainException::class);
        ActivityLog::record('contact.created')->delete();
    }

    public function test_filters_by_kind_person_period_and_words(): void
    {
        $c = $this->contact();
        ActivityLog::record('contact.created', $c);
        $this->trip($c);
        ActivityLog::record('payment.added', TripFile::first(), null, ['amount_cents' => 60000]);
        ActivityLog::create(['user_id' => null, 'action' => 'contact.created', 'subject_type' => $c->getMorphClass(), 'subject_id' => $c->id]);
        ActivityLog::create(['user_id' => $this->karim->id, 'action' => 'trip.passports_purged', 'subject_type' => (new TripFile)->getMorphClass(), 'subject_id' => TripFile::first()->id]);
        ActivityLog::create(['user_id' => null, 'action' => 'user.password', 'subject_type' => $this->karim->getMorphClass(), 'subject_id' => $this->karim->id]);

        $n = fn (string $q) => $this->getJson("/api/journal?$q")->assertOk()->json('meta.total');
        $this->assertSame(5, $n(''));
        $this->assertSame(2, $n('kind=clients'));
        $this->assertSame(1, $n('kind=voyages'));
        $this->assertSame(1, $n('person=site'));
        $this->assertSame(1, $n('person=auto')); // jamais au nom de qui avait la page ouverte
        $this->assertSame(1, $n('person='.$this->karim->id));
        $this->assertSame(2, $n('person='.$this->laura->id));
        $this->assertSame(4, $n('q=dubois'));
        $this->assertSame(1, $n('q=dubois%20paiement'));
        $this->assertSame(2, $n('q=0003'));
        $this->assertSame(4, $n('q=0612345678'));
        $this->assertSame(1, $n('q=karim'));
        $this->assertStringContainsString('600', $this->said($this->getJson('/api/journal?kind=voyages')->json('data.0')));

        $this->travel(40)->days();
        $this->assertSame(0, $n(''));
        $this->assertSame(5, $n('days=365'));
        $this->getJson('/api/journal?kind=autre')->assertStatus(422);
    }

    public function test_a_selection_done_at_once_is_one_line(): void
    {
        $ids = [$this->contact('A')->id, $this->contact('B')->id, $this->contact('C')->id];
        foreach ($ids as $id) {
            ActivityLog::record('contact.archived', Contact::find($id));
        }
        $lines = $this->getJson('/api/journal')->json('data');
        $this->assertCount(1, $lines);
        $this->assertSame('Laura a archivé 3 fiches', $this->said($lines[0]));
        $this->assertCount(3, $lines[0]['ids']);
        $this->assertCount(3, $lines[0]['items']);
    }

    public function test_exports_the_filtered_lines_or_the_chosen_ones_and_notes_it(): void
    {
        $c = $this->contact();
        ActivityLog::record('contact.created', $c);
        $one = ActivityLog::record('contact.archived', $c);

        $this->assertCount(2, $this->postJson('/api/journal/export', [])->assertOk()->json('sheet.rows'));
        $this->assertCount(1, $this->postJson('/api/journal/export', ['ids' => [$one->id]])->json('sheet.rows'));
        $this->assertSame('Laura a exporté 1 ligne du journal', $this->said($this->getJson('/api/journal')->json('data.0')));
    }

    public function test_the_ip_is_the_person_s_only_when_the_site_vouches_for_it(): void
    {
        config(['services.intake.key' => $key = str_repeat('k', 32)]);
        $id = $this->contact()->id;
        $this->patchJson("/api/contacts/$id", ['country' => 'Belgique'], ['X-Visitor-Ip' => '81.2.69.160', 'X-Intake-Key' => $key])->assertOk();
        $this->assertSame('81.2.69.160', ActivityLog::latest('id')->first()->ip);
        $this->patchJson("/api/contacts/$id", ['country' => 'Suisse'], ['X-Visitor-Ip' => '81.2.69.160', 'X-Intake-Key' => 'faux'])->assertOk();
        $this->assertSame('127.0.0.1', ActivityLog::latest('id')->first()->ip);
    }

    // ---- Effacer une personne -----------------------------------------------------------------------------------

    public function test_erasing_a_client_takes_them_out_of_earlier_lines(): void
    {
        $c = $this->contact('Claire', 'Dubois', ['email' => 'claire@example.test']);
        $id = $c->id;
        $this->patchJson("/api/contacts/$id", ['last_name' => 'Dubois', 'phone' => '06 99 99 99 99'])->assertOk();
        $r = TravelRequest::create(['contact_id' => $id, 'stage' => 'nouveau', 'source' => 'site', 'notes' => 'Allergie de Claire']);
        ActivityLog::record('request.updated', $r, ['notes' => null], ['notes' => 'Allergie de Claire']);
        $q = Quote::create(['travel_request_id' => $r->id, 'subject' => 'Voyage']);
        ActivityLog::record('quote.emailed', $q, null, ['name' => $q->reference, 'total_cents' => 5000, 'to' => 'claire@example.test', 'subject' => 'Pour Claire']);
        $f = $this->trip($c);
        ActivityLog::record('traveler.added', $f, null, ['name' => 'Claire Dubois']);
        ActivityLog::record('payment.added', $f, null, ['amount_cents' => 60000, 'method' => 'carte', 'note' => 'Carte de Claire']);
        $this->patchJson("/api/contacts/{$this->contact('Autre', 'Client', ['email' => 'autre@example.test', 'phone' => '07 11 11 11 11'])->id}", ['last_name' => 'Voisin'])->assertOk();

        $c->forceFill(['archived_at' => now()])->save();
        $this->postJson('/api/contacts/bulk', ['ids' => [$id], 'action' => 'delete'])->assertOk();
        $this->assertDatabaseMissing('contacts', ['id' => $id]);

        $all = ActivityLog::query()->get()->map(fn ($l) => json_encode([$l->before, $l->after], JSON_UNESCAPED_UNICODE))->implode(' ');
        foreach (['Claire', 'Dubois', 'claire@', '99 99', 'Allergie'] as $personal) {
            $this->assertStringNotContainsString($personal, $all);
        }
        $this->assertStringContainsString('60000', $all);         // un montant n'est pas une personne
        $this->assertStringContainsString($q->reference, $all);   // le numéro ne doit pas resservir
        $this->assertStringContainsString('Voisin', $all);        // les autres clients restent
        $this->assertStringContainsString("fiche client n° $id", $this->said($this->getJson('/api/journal?kind=suppressions&q=client')->json('data.0')));
        $this->getJson('/api/journal')->assertOk();
    }

    public function test_an_erased_client_says_until_when_a_copy_still_has_them(): void
    {
        $line = fn () => $this->getJson('/api/journal?kind=suppressions')->assertOk()->json('data.0');
        ActivityLog::create(['action' => 'contact.deleted', 'subject_type' => (new Contact)->getMorphClass(), 'subject_id' => 999]);
        $this->assertNull($line()['recover_until']);
        Backup::create(['file' => 'x', 'kind' => Backup::NIGHT, 'state' => 'complete', 'taken_at' => now()->subHours(8)]);
        $this->assertSame('2027-01-29', $line()['recover_until']);
    }

    public function test_the_morning_clears_what_an_earlier_erasure_left(): void
    {
        ActivityLog::create(['action' => 'contact.updated', 'subject_type' => (new Contact)->getMorphClass(), 'subject_id' => 999, 'before' => ['phone' => '06'], 'after' => ['phone' => '07']]);
        ActivityLog::tidy();
        $this->assertNull(ActivityLog::first()->before);
        $this->assertSame(1, ActivityLog::count());
    }

    // ---- 12 mois ------------------------------------------------------------------------------------------------

    public function test_lines_go_after_twelve_months_except_the_history_of_a_living_file(): void
    {
        $c = $this->contact();
        $f = $this->trip($c);
        $log = fn (string $action, $subject = null, ?array $b = null, ?array $a = null) => ActivityLog::record($action, $subject, $b, $a)->id;
        $kept = [$log('payment.added', $f, null, ['amount_cents' => 100]), $log('contact.updated', $c, ['phone' => '06'], ['phone' => '07'])];
        $gone = [$log('user.password'), $log('figures.viewed', null, null, ['what' => 'rapports']), $log('traveler.passport_viewed', $f, null, ['name' => 'X']), $log('user.updated', $this->karim, ['name' => 'K'], ['name' => 'Karim'])];
        ActivityLog::create(['action' => 'trip.deleted', 'subject_type' => $f->getMorphClass(), 'subject_id' => 888, 'after' => ['reference' => 'GE-1']]);

        $this->travelTo('2027-12-30 09:00:00');
        ActivityLog::tidy();
        $this->assertSame(7, ActivityLog::count());

        $this->travelTo('2027-12-31 09:00:00');
        $recent = $log('user.password');
        ActivityLog::tidy();
        $this->assertEqualsCanonicalizing([...$kept, $recent], ActivityLog::pluck('id')->all());
        $this->assertNull(ActivityLog::find($kept[0])->ip);
        $this->assertSame(['amount_cents' => 100], ActivityLog::find($kept[0])->after);
        $this->assertNull(ActivityLog::find($kept[1])->before);
        $this->assertSame(1, $this->getJson('/api/journal?days=365')->json('meta.total'));
        $this->getJson("/api/contacts/$c->id")->assertOk();
        $this->getJson("/api/trip-files/$f->id")->assertOk();
    }

    // ---- L'administrateur technique et les chiffres -------------------------------------------------------------

    public function test_the_technical_administrator_leaves_a_line_when_opening_figures(): void
    {
        $a = $this->apporteur();
        $this->getJson('/api/dashboard')->assertOk();
        $this->assertSame(0, ActivityLog::where('action', 'figures.viewed')->count()); // la direction est chez elle

        Sanctum::actingAs($this->karim);
        $this->getJson('/api/dashboard')->assertOk();
        $this->getJson('/api/dashboard')->assertOk();
        $this->getJson('/api/reports?from=2026-01-01&to=2026-12-30')->assertOk();
        $this->getJson('/api/apporteurs')->assertOk();
        $this->getJson("/api/apporteurs/$a->id")->assertOk();
        $this->assertSame(4, ActivityLog::where('action', 'figures.viewed')->count());

        $this->travel(61)->minutes();
        $this->getJson('/api/dashboard')->assertOk();
        $this->assertSame(5, ActivityLog::where('action', 'figures.viewed')->count());

        $said = array_map($this->said(...), $this->getJson('/api/journal?kind=consultations')->json('data'));
        $this->assertContains('Karim a consulté les commissions de Anaïs', $said);
        $this->assertContains('Karim a consulté les rapports', $said);
    }
}
