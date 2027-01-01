<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Alert;
use App\Models\Contact;
use App\Models\TripFile;
use App\Models\User;
use App\Services\Alerts;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AlertTest extends TestCase
{
    use RefreshDatabase;

    private const KEY = 'cle-partagee-de-test-0123456789abcdef';

    private User $laura;

    private User $karim;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2027-01-04 10:00:00');
        config(['services.intake.key' => self::KEY]);
        $this->laura = $this->user('Laura', Role::Direction);
        $this->karim = $this->user('Karim', Role::TechAdmin);
        $this->user('Anais', Role::Apporteur);
        Sanctum::actingAs($this->laura);
        Route::middleware('api')->get('/api/essai-panne', fn () => throw new \RuntimeException('Client Claire Dubois introuvable'));
    }

    private function user(string $name, Role $role): User
    {
        return User::create(['name' => $name, 'email' => strtolower($name).'@get.fr', 'password' => 'secret-pass-123', 'role' => $role])->fresh();
    }

    private function waiting(): array
    {
        return $this->postJson('/api/intake/alerts', [], ['X-Intake-Key' => self::KEY])->assertOk()->json('alerts');
    }

    private function sent(array $alerts): void
    {
        $this->postJson('/api/intake/alerts/sent', ['keys' => array_column($alerts, 'key')], ['X-Intake-Key' => self::KEY])->assertNoContent();
    }

    public function test_only_the_site_can_read_the_alerts(): void
    {
        $this->postJson('/api/intake/alerts')->assertStatus(401);
        $this->postJson('/api/intake/alerts/sent', ['keys' => ['x']])->assertStatus(401);
    }

    public function test_a_repeated_error_is_told_once_a_day_to_the_technical_administrator_without_personal_data(): void
    {
        $this->getJson('/api/essai-panne')->assertStatus(500)->assertHeaderMissing('X-Crm-Alert');
        $this->getJson('/api/essai-panne')->assertHeaderMissing('X-Crm-Alert');
        $this->assertSame([], $this->waiting());

        $this->getJson('/api/essai-panne')->assertStatus(500)->assertHeader('X-Crm-Alert', '1');
        $alerts = $this->waiting();
        $this->assertCount(1, $alerts);
        $this->assertSame(['error', 3, ['karim@get.fr'], 'RuntimeException', 'api/essai-panne'], [$alerts[0]['kind'], $alerts[0]['count'], $alerts[0]['to'], $alerts[0]['what'], $alerts[0]['page']]);
        $this->assertStringNotContainsString('Dubois', json_encode($alerts).Alert::query()->get()->toJson());

        $this->sent($alerts);
        $this->getJson('/api/essai-panne')->assertHeaderMissing('X-Crm-Alert');
        $this->assertSame([], $this->waiting());

        $this->travel(1)->days();
        foreach (range(1, 3) as $i) {
            $r = $this->getJson('/api/essai-panne');
        }
        $r->assertHeader('X-Crm-Alert', '1');
        $this->karim->update(['active' => false]);
        $this->assertSame(['laura@get.fr'], $this->waiting()[0]['to']); // personne d'autre à prévenir
    }

    public function test_an_ordinary_refusal_is_not_an_error(): void
    {
        foreach (range(1, 4) as $i) {
            $this->postJson('/api/contacts', [])->assertStatus(422)->assertHeaderMissing('X-Crm-Alert');
            $this->getJson('/api/contacts/999')->assertNotFound();
        }
        $this->assertSame(0, Alert::count());
    }

    public function test_a_database_that_does_not_answer_is_told_too(): void
    {
        Schema::drop('alerts');
        $this->getJson('/api/essai-panne')->assertStatus(500)->assertHeader('X-Crm-Alert', 'base');
    }

    public function test_many_passports_in_an_hour(): void
    {
        $c = Contact::create(['first_name' => 'Claire', 'last_name' => 'Dubois', 'email' => 'c@example.test']);
        $f = TripFile::create(['reference' => 'GE-1', 'contact_id' => $c->id, 'circuit' => 'Maroc', 'departure_on' => '2027-06-01', 'return_on' => '2027-06-10', 'total_cents' => 1000]);
        $people = collect(range(1, 11))->map(fn ($i) => $f->travelers()->create(['first_name' => "V$i", 'last_name' => 'Test', 'passport_number' => "P$i"]));
        $show = fn ($t) => $this->postJson("/api/trip-files/{$f->id}/travelers/{$t->id}/passport")->assertOk();

        foreach (range(1, 12) as $i) {
            $show($people[0])->assertHeaderMissing('X-Crm-Alert'); // le même, douze fois : un seul passeport
        }
        $people->slice(1, 8)->each($show);
        $this->assertSame([], $this->waiting());
        $show($people[9])->assertHeader('X-Crm-Alert', '1');
        $show($people[10]);
        $a = $this->waiting()[0];
        $this->assertSame(['passports', 11, 'Laura', ['laura@get.fr', 'karim@get.fr']], [$a['kind'], $a['count'], $a['who'], $a['to']]);
    }

    public function test_passports_seen_over_a_day_are_not_a_series(): void
    {
        foreach (range(1, 12) as $i) {
            ActivityLog::record('traveler.passport_viewed', $this->laura, null, ['name' => "V$i"]);
            $this->travel(10)->minutes();
        }
        $this->assertSame([], $this->waiting());
    }

    public function test_deleting_many_clients_at_once_counts_them_all(): void
    {
        $ids = collect(range(1, 7))->map(fn ($i) => Contact::create(['first_name' => "C$i", 'last_name' => 'Test', 'email' => "c$i@example.test"])->id);
        foreach ($ids as $i => $id) {
            ActivityLog::record('contact.deleted', (new Contact)->forceFill(['id' => $id]));
        }
        $a = $this->waiting();
        $this->assertCount(1, $a);
        $this->assertSame('deletions', $a[0]['kind']);
        $this->assertGreaterThanOrEqual(7, $a[0]['count']);
        $this->sent($a);
        ActivityLog::record('contact.deleted', $this->laura);
        $this->assertSame([], $this->waiting());
    }

    public function test_exports_and_backups(): void
    {
        ActivityLog::record('newsletter.exported', null, null, ['count' => 499]);
        ActivityLog::record('report.exported', null, null, ['rows' => ['ventes' => 200, 'paiements' => 299]]);
        $this->assertSame([], $this->waiting());
        ActivityLog::record('report.exported', null, null, ['rows' => ['ventes' => 200, 'paiements' => 300]]);
        ActivityLog::record('backup.downloaded');
        $this->assertSame([['export', 500], ['backup', 1]], array_map(fn ($a) => [$a['kind'], $a['count']], $this->waiting()));

        $this->travel(31)->days();
        Alerts::tidy();
        $this->assertSame(0, Alert::count());
    }
}
