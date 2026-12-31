<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Apporteur;
use App\Models\CommissionPayout;
use App\Models\Contact;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ApporteurTest extends TestCase
{
    use RefreshDatabase;

    private const KEY = 'test-intake-key-test-intake-key-0123';

    private User $laura;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-28 10:00:00');
        config(['services.intake.key' => self::KEY]);
        $this->laura = User::create(['name' => 'Laura', 'email' => 'laura@get.fr', 'password' => 'secret-pass-123', 'role' => Role::Direction])->fresh();
        Sanctum::actingAs($this->laura);
    }

    private function apporteur(string $name = 'Anaïs', bool $account = true): Apporteur
    {
        $email = strtolower(\Str::ascii($name)).'@example.test';
        $user = $account ? User::create(['name' => $name, 'email' => $email, 'password' => 'secret-pass-123', 'role' => Role::Apporteur]) : null;

        return Apporteur::create(['name' => $name, 'email' => $email, 'user_id' => $user?->id])->fresh();
    }

    private function trip(?Apporteur $a, int $total = 300000, int $paid = 0, string $client = 'Girard'): TripFile
    {
        $c = Contact::create(['first_name' => 'T', 'last_name' => $client, 'email' => uniqid().'@example.test', 'apporteur_id' => $a?->id]);
        $f = TripFile::create(['reference' => 'GE-20261201-'.random_int(1000, 9999), 'contact_id' => $c->id, 'apporteur_id' => $a?->id, 'circuit' => 'Kenya', 'departure_on' => '2027-06-01', 'return_on' => '2027-06-10', 'total_cents' => $total]);
        $f->openSeats(1);
        if ($paid) {
            $this->received($f, $paid);
        }

        return $f->fresh();
    }

    private function received(TripFile $f, int $cents): void
    {
        $f->payments()->create(['amount_cents' => $cents, 'received_on' => '2026-12-18', 'method' => 'virement']);
        $f->sync();
    }

    private function pay(Apporteur $a, array $trips, int $expected, array $extra = [])
    {
        return $this->postJson("/api/apporteurs/{$a->id}/payouts", $extra + ['trip_ids' => array_map(fn ($t) => $t->id, $trips), 'expected_cents' => $expected, 'paid_on' => '2026-12-28', 'method' => 'virement']);
    }

    private function money(Apporteur $a): array
    {
        $r = $this->getJson("/api/apporteurs/{$a->id}")->assertOk();

        return [$r->json('due_cents'), $r->json('upcoming_cents'), $r->json('paid_cents')];
    }

    public function test_a_commission_is_due_once_the_client_has_paid_everything(): void
    {
        $a = $this->apporteur();
        $f = $this->trip($a, 300000, 99000);
        $this->assertSame([0, 30000, 0], $this->money($a));
        $this->received($f, 201000); // les noms des voyageurs manquent encore : cela ne change rien à la commission
        $this->assertSame([30000, 0, 0], $this->money($a));

        $this->pay($a, [$f], 30000)->assertCreated()->assertJsonPath('due_cents', 0)->assertJsonPath('payout.trips.0.client', 'T Girard');
        $this->assertSame([0, 0, 30000], $this->money($a));
    }

    public function test_a_new_rate_or_a_closed_access_does_not_touch_what_is_sold(): void
    {
        $a = $this->apporteur();
        $this->trip($a, 300000, 300000);
        $this->putJson("/api/apporteurs/{$a->id}", ['name' => 'Anaïs', 'email' => $a->email, 'commission_rate_bp' => 500])->assertOk();
        $this->assertSame(30000, $this->money($a)[0]);
        $this->trip($a->fresh(), 100000, 100000);
        $this->assertSame(35000, $this->money($a)[0]);

        $this->postJson('/api/apporteurs/activate', ['ids' => [$a->id], 'active' => false])->assertJson(['done' => 1]);
        $this->assertSame(35000, $this->money($a)[0]);
        $this->trip($a->fresh(), 100000, 100000); // vendu après : rien
        $this->assertSame(35000, $this->money($a)[0]);
    }

    public function test_a_stale_total_a_double_click_or_a_trip_of_someone_else_pays_nothing(): void
    {
        $a = $this->apporteur();
        $f = $this->trip($a, 300000, 300000);
        $this->pay($a, [$f], 29999)->assertStatus(422);
        $this->pay($a, [$f, $this->trip($this->apporteur('Marjorie'), 100000, 100000)], 40000)->assertStatus(422);
        $this->pay($a, [$this->trip($a, 100000, 1000)], 10000)->assertStatus(422);
        $this->pay($a, [$f], 30000, ['paid_on' => '2026-12-29'])->assertStatus(422);
        $this->pay($a, [$f], 30000)->assertCreated();
        $this->pay($a, [$f], 30000)->assertStatus(422);
        $this->assertSame(1, CommissionPayout::count());
    }

    public function test_a_trip_cancelled_after_the_payout_is_taken_back_on_the_next_one(): void
    {
        $a = $this->apporteur();
        $gone = $this->trip($a, 100000, 100000);
        $this->pay($a, [$gone], 10000)->assertCreated();
        $this->postJson("/api/trip-files/{$gone->id}/cancel", ['by' => 'client', 'reason' => 'Santé', 'refund_cents' => 85000])->assertOk();
        $this->assertSame(-10000, $this->money($a)[0]);
        $this->pay($a, [$gone], -10000)->assertStatus(422);

        $next = $this->trip($a, 300000, 300000);
        $this->pay($a, [$gone, $next], 20000)->assertCreated();
        $this->assertSame([0, 0, 30000], $this->money($a));
    }

    public function test_a_corrected_price_leaves_only_the_difference(): void
    {
        $a = $this->apporteur();
        $f = $this->trip($a, 100000, 100000);
        $this->pay($a, [$f], 10000)->assertCreated();
        $f->fresh()->update(['total_cents' => 150000]);
        $this->assertSame([0, 5000, 10000], $this->money($a));
        $this->received($f->fresh(), 50000);
        $this->assertSame([5000, 0, 10000], $this->money($a));
        $this->assertSame('corrected', $this->getJson("/api/apporteurs/{$a->id}")->json('due.0.why'));
    }

    public function test_a_payout_noted_by_mistake_can_be_undone_and_is_journaled(): void
    {
        $a = $this->apporteur();
        $f = $this->trip($a, 100000, 100000);
        $id = $this->pay($a, [$f], 10000)->json('payout.id');
        $this->deleteJson('/api/apporteurs/'.$this->apporteur('Marjorie')->id."/payouts/$id")->assertNotFound();
        $this->deleteJson("/api/apporteurs/{$a->id}/payouts/$id")->assertOk()->assertJsonPath('due_cents', 10000);
        $this->assertDatabaseHas('activity_logs', ['action' => 'commission.unpaid', 'user_id' => $this->laura->id]);
    }

    public function test_an_apporteur_only_reads_their_own_figures(): void
    {
        $a = $this->apporteur();
        $m = $this->apporteur('Marjorie');
        $this->trip($a, 300000, 300000);
        $this->trip($m, 900000, 900000, 'Secret');
        Sanctum::actingAs($a->user->fresh());

        $this->getJson('/api/commissions')->assertOk()->assertJsonPath('due_cents', 30000)->assertJsonCount(1, 'due')->assertDontSee('Secret');
        foreach ([['get', '/api/apporteurs'], ['get', "/api/apporteurs/{$a->id}"], ['post', '/api/apporteurs'], ['put', "/api/apporteurs/{$a->id}"], ['post', '/api/apporteurs/activate'],
            ['post', "/api/apporteurs/{$a->id}/access"], ['post', "/api/apporteurs/{$a->id}/payouts"]] as [$verb, $url]) {
            $this->json($verb, $url)->assertForbidden();
        }
        $c = Contact::where('apporteur_id', $a->id)->first();
        $this->putJson("/api/contacts/{$c->id}/apporteur", ['apporteur_id' => null])->assertForbidden();
        $this->assertArrayNotHasKey('brought_by', $this->getJson("/api/contacts/{$c->id}")->assertOk()->json());
        $this->getJson("/api/contacts?filter=tous&apporteur={$m->id}")->assertJsonPath('meta.total', 1)->assertDontSee('Secret');
        Sanctum::actingAs($this->laura);
        $this->getJson('/api/commissions')->assertNotFound();
    }

    public function test_an_apporteur_sees_the_payments_but_never_records_them(): void
    {
        $a = $this->apporteur();
        $f = $this->trip($a, 300000, 99000);
        $url = "/api/trip-files/{$f->id}/payments";
        $data = ['amount_cents' => 201000, 'received_on' => '2026-12-28', 'method' => 'virement'];
        Sanctum::actingAs($a->user->fresh());
        $id = $this->getJson("/api/trip-files/{$f->id}")->assertOk()->assertJsonPath('can_pay', false)->assertJsonPath('payments.0.amount_cents', 99000)->json('payments.0.id');
        $this->postJson($url, $data)->assertForbidden();
        $this->putJson("$url/$id", $data)->assertForbidden();
        $this->deleteJson("$url/$id")->assertForbidden();
        $this->assertSame(99000, $f->fresh()->paid_cents);

        Sanctum::actingAs($this->laura);
        $this->postJson($url, $data)->assertOk()->assertJsonPath('can_pay', true);
        $this->assertSame(30000, $this->money($a)[0]);
    }

    public function test_the_invitation_link_opens_the_account_once(): void
    {
        $new = ['name' => 'Karim Benali', 'phone' => '0600', 'commission_rate_bp' => 800];
        $this->postJson('/api/apporteurs', $new + ['access' => true])->assertStatus(422);
        $this->postJson('/api/apporteurs', $new + ['email' => 'laura@get.fr'])->assertStatus(422);
        $r = $this->postJson('/api/apporteurs', $new + ['email' => 'Karim@Example.test', 'access' => true])->assertCreated()->assertJsonPath('access', 'invited');
        $token = $r->json('invite.token');
        $this->assertDatabaseMissing('users', ['access_token' => $token]);

        $key = ['X-Intake-Key' => self::KEY];
        $this->postJson('/api/intake/access/find', ['token' => $token], $key)->assertOk()->assertJson(['email' => 'karim@example.test']);
        $this->postJson('/api/intake/access/find', ['token' => 'x'], $key)->assertNotFound();
        $this->postJson('/api/intake/access/find', ['token' => $token])->assertStatus(401);
        $this->postJson('/api/intake/access', ['token' => $token, 'password' => 'court', 'password_confirmation' => 'court'], $key)->assertStatus(422);
        $pass = ['password' => 'un-mot-de-passe-long', 'password_confirmation' => 'un-mot-de-passe-long'];
        $this->postJson('/api/intake/access', ['token' => $token] + $pass, $key)->assertOk();
        $this->postJson('/api/intake/access', ['token' => $token] + $pass, $key)->assertNotFound();
        $t = $this->postJson('/api/auth/login', ['email' => 'karim@example.test', 'password' => $pass['password']])->assertOk()->assertJsonPath('step', 'done')->json('ticket');
        $this->postJson('/api/auth/session', ['ticket' => $t])->assertOk()->assertJsonPath('user.role', 'apporteur');
        $this->getJson('/api/apporteurs/'.$r->json('id'))->assertJsonPath('access', 'used');
    }

    public function test_a_link_dies_with_time_a_new_email_or_a_closed_access(): void
    {
        $a = $this->apporteur();
        $key = ['X-Intake-Key' => self::KEY];
        $link = fn () => $this->postJson("/api/apporteurs/{$a->id}/access")->assertOk()->json('invite.token');
        $dead = fn ($t) => $this->postJson('/api/intake/access/find', ['token' => $t], $key)->assertNotFound();

        $t = $link();
        $this->travel(8)->days();
        $dead($t);
        $this->assertSame('expired', $this->getJson("/api/apporteurs/{$a->id}")->json('access'));
        $t = $link();
        $this->putJson("/api/apporteurs/{$a->id}", ['name' => 'Anaïs', 'email' => 'autre@example.test', 'commission_rate_bp' => 1000])->assertOk();
        $dead($t);
        $this->assertSame('autre@example.test', $a->user->fresh()->email);
        $this->putJson("/api/apporteurs/{$a->id}", ['name' => 'Anaïs', 'email' => null, 'commission_rate_bp' => 1000])->assertStatus(422);
        $t = $link();
        $a->user->createToken('x');
        $this->postJson('/api/apporteurs/activate', ['ids' => [$a->id], 'active' => false])->assertOk();
        $dead($t);
        $this->assertSame(0, $a->user->tokens()->count());
        $this->postJson('/api/auth/login', ['email' => 'autre@example.test', 'password' => 'secret-pass-123'])->assertStatus(401);
        $this->postJson("/api/apporteurs/{$a->id}/access")->assertStatus(422);
        $this->postJson('/api/apporteurs/activate', ['ids' => [$a->id], 'active' => true])->assertOk();
        $this->postJson('/api/auth/login', ['email' => 'autre@example.test', 'password' => 'secret-pass-123'])->assertOk();
    }

    public function test_giving_a_client_moves_open_requests_and_only_the_chosen_trips(): void
    {
        [$a, $m] = [$this->apporteur(), $this->apporteur('Marjorie')];
        $m->update(['commission_rate_bp' => 500]);
        $f = $this->trip($a, 300000, 300000);
        $c = $f->contact;
        $open = TravelRequest::create(['contact_id' => $c->id, 'apporteur_id' => $a->id, 'stage' => 'en_discussion']);
        $won = TravelRequest::create(['contact_id' => $c->id, 'apporteur_id' => $a->id, 'stage' => 'gagne']);
        $this->getJson("/api/contacts/{$c->id}")->assertJsonPath('brought_by.now.name', 'Anaïs')->assertJsonPath('brought_by.trips.0.id', $f->id);

        $this->putJson("/api/contacts/{$c->id}/apporteur", ['apporteur_id' => $m->id])->assertOk()->assertJsonPath('brought_by.now.name', 'Marjorie')->assertSee('Client confi');
        $this->assertSame([$m->id, $a->id, $a->id], [$open->fresh()->apporteur_id, $won->fresh()->apporteur_id, $f->fresh()->apporteur_id]);

        $this->putJson("/api/contacts/{$c->id}/apporteur", ['apporteur_id' => $m->id, 'trip_ids' => [$f->id]])->assertOk();
        $this->assertSame(0, $this->money($a)[0]);
        $this->assertSame(15000, $this->money($m)[0]); // à son propre taux

        $this->pay($m, [$f], 15000)->assertCreated();
        $this->putJson("/api/contacts/{$c->id}/apporteur", ['apporteur_id' => null, 'trip_ids' => [$f->id]])->assertOk()->assertJsonPath('brought_by.now', null);
        $this->assertSame($m->id, $f->fresh()->apporteur_id); // déjà versé : le voyage reste

        $a->update(['active' => false]);
        $this->putJson("/api/contacts/{$c->id}/apporteur", ['apporteur_id' => $a->id])->assertStatus(422);
    }

    public function test_a_trip_with_a_commission_paid_cannot_be_deleted(): void
    {
        $a = $this->apporteur();
        $f = $this->trip($a, 100000, 100000);
        $this->pay($a, [$f], 10000)->assertCreated();
        $f->payments()->delete();
        $f->fresh()->sync();
        $this->assertSame([0, 0, 10000], $this->money($a)); // déjà versé, le client doit de nouveau payer : rien à reprendre
        $this->postJson('/api/trip-files/bulk', ['ids' => [$f->id], 'action' => 'delete'])->assertJson(['done' => 0]);
        $this->postJson('/api/contacts/bulk', ['ids' => [$f->contact_id], 'action' => 'delete'])->assertJson(['done' => 0]);
    }

    public function test_the_list_counts_and_filters_by_person(): void
    {
        $a = $this->apporteur();
        $this->trip($a, 300000, 300000);
        $this->trip(null, 300000);
        $this->getJson('/api/apporteurs')->assertJsonPath('data.0.clients', 1)->assertJsonPath('data.0.due_cents', 30000);
        $this->getJson("/api/contacts?filter=tous&apporteur={$a->id}")->assertJsonPath('meta.total', 1);
        $this->getJson("/api/trip-files?filter=tous&apporteur={$a->id}")->assertJsonPath('meta.total', 1);
        $this->getJson("/api/quotes?apporteur={$a->id}")->assertJsonPath('meta.total', 0);
    }
}
