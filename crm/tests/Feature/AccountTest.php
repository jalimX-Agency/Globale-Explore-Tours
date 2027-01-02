<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Task;
use App\Models\TripFile;
use App\Models\User;
use App\Services\TwoFactor;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Entrer dans le CRM, la double vérification, et qui a un accès. Avec de vrais jetons : c'est eux que l'on vérifie. */
class AccountTest extends TestCase
{
    use RefreshDatabase;

    private const PASS = 'secret-pass-123';

    private const KEY = 'test-intake-key-test-intake-key-0123';

    private User $laura;

    private string $token;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-31 10:00:00');
        config(['services.intake.key' => self::KEY]);
        $this->laura = $this->person('Laura');
        $this->token = $this->signedIn($this->laura);
    }

    private function person(string $name, Role $role = Role::Direction): User
    {
        $u = User::create(['name' => $name, 'email' => strtolower($name).'@example.test', 'password' => self::PASS, 'role' => $role]);
        if ($role === Role::Apporteur) {
            Apporteur::create(['name' => $name, 'email' => $u->email, 'user_id' => $u->id]);
        }

        return $u->fresh();
    }

    private function signedIn(User $u): string
    {
        return $u->createToken('Test', ['*'], now()->addHours(8))->plainTextToken;
    }

    private function as(?string $token, string $method, string $path, array $body = []): TestResponse
    {
        $this->app['auth']->forgetGuards(); // chaque appel relit son jeton

        return $this->json($method, '/api'.$path, $body, $token ? ['Authorization' => "Bearer $token"] : []);
    }

    private function login(User $u, array $more = [], string $pass = self::PASS): TestResponse
    {
        return $this->as(null, 'POST', '/auth/login', ['email' => $u->email, 'password' => $pass] + $more);
    }

    private function codeNow(string $secret, int $shift = 0): string
    {
        return TwoFactor::code($secret, intdiv(now()->getTimestamp(), 30) + $shift);
    }

    /** @return array{0: string, 1: list<string>} le secret et les codes de secours */
    private function protect(User $u): array
    {
        $secret = TwoFactor::prepare($u)['secret'];
        $codes = TwoFactor::confirm($u, $this->codeNow($secret));
        $this->travel(1)->minutes();

        return [$secret, $codes];
    }

    public function test_the_codes_are_those_of_the_standard(): void
    {
        $secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // RFC 6238, annexe B
        foreach ([59 => '287082', 1111111109 => '081804', 1234567890 => '005924', 20000000000 => '353130'] as $time => $code) {
            $this->assertSame($code, TwoFactor::code($secret, intdiv($time, 30)));
        }
    }

    public function test_an_administrator_has_a_week_to_protect_their_access(): void
    {
        $r = $this->login($this->laura)->assertOk()->assertJsonPath('step', 'setup')->assertJsonMissingPath('token');
        $this->assertStringStartsWith('otpauth://totp/Globale%20Explore%20Tours%3Alaura%40example.test?secret=', $r->json('uri'));
        $this->assertNotNull($r->json('later'));
        $this->as(null, 'POST', '/auth/session', ['ticket' => $r->json('ticket')])->assertStatus(410); // pas encore
        $done = $this->as(null, 'POST', '/auth/later', ['ticket' => $r->json('ticket')])->assertOk()->json('ticket');
        $token = $this->as(null, 'POST', '/auth/session', ['ticket' => $done, 'device' => 'Chrome sur Windows'])->assertOk()->json('token');
        $this->as(null, 'POST', '/auth/session', ['ticket' => $done])->assertStatus(410); // une seule fois
        $this->as($token, 'GET', '/me')->assertOk();

        $this->travel(8)->days();
        $r = $this->login($this->laura)->assertJsonPath('later', null);
        $this->as(null, 'POST', '/auth/later', ['ticket' => $r->json('ticket')])->assertStatus(422);
        $this->as(null, 'POST', '/auth/setup', ['ticket' => $r->json('ticket'), 'code' => '000 000'])->assertStatus(422);
        $code = $this->codeNow($r->json('secret'));
        $on = $this->as(null, 'POST', '/auth/setup', ['ticket' => $r->json('ticket'), 'code' => substr($code, 0, 3).' '.substr($code, 3)])->assertOk()->assertJsonCount(8, 'codes');
        $this->as(null, 'POST', '/auth/session', ['ticket' => $on->json('ticket')])->assertOk();

        $raw = DB::table('users')->where('id', $this->laura->id)->first();
        $this->assertStringNotContainsString($r->json('secret'), $raw->two_factor_secret);
        $this->assertStringNotContainsString($on->json('codes.0'), $raw->recovery_codes);
    }

    public function test_the_code_is_asked_and_works_once(): void
    {
        [$secret, $codes] = $this->protect($this->laura);
        $t = $this->login($this->laura)->assertJsonPath('step', 'code')->json('ticket');
        $this->as(null, 'POST', '/auth/later', ['ticket' => $t])->assertStatus(410);
        $this->as(null, 'POST', '/auth/code', ['ticket' => $t, 'code' => $this->codeNow($secret, 5)])->assertStatus(422);
        $code = $this->codeNow($secret);
        $this->as(null, 'POST', '/auth/code', ['ticket' => $t, 'code' => $code])->assertOk()->assertJsonPath('step', 'done')->assertJsonMissingPath('trusted');
        $t = $this->login($this->laura)->json('ticket');
        $this->as(null, 'POST', '/auth/code', ['ticket' => $t, 'code' => $code])->assertStatus(422);

        $this->as(null, 'POST', '/auth/code', ['ticket' => $t, 'code' => strtolower($codes[0])])->assertOk();
        $t = $this->login($this->laura)->json('ticket');
        $this->as(null, 'POST', '/auth/code', ['ticket' => $t, 'code' => $codes[0]])->assertStatus(422);
        $this->assertCount(7, $this->laura->fresh()->recovery_codes);
    }

    public function test_guessing_codes_is_stopped_even_with_new_tickets(): void
    {
        [$secret] = $this->protect($this->laura);
        for ($i = 0; $i < 5; $i++) {
            $this->as(null, 'POST', '/auth/code', ['ticket' => $this->login($this->laura)->json('ticket'), 'code' => $this->codeNow($secret, 9)])->assertStatus(422);
        }
        $this->as(null, 'POST', '/auth/code', ['ticket' => $this->login($this->laura)->json('ticket'), 'code' => $this->codeNow($secret)])->assertStatus(429);
    }

    public function test_a_trusted_device_skips_the_code_until_it_is_signed_out(): void
    {
        [$secret] = $this->protect($this->laura);
        $r = $this->as(null, 'POST', '/auth/code', ['ticket' => $this->login($this->laura)->json('ticket'), 'code' => $this->codeNow($secret), 'trust' => true])->assertOk();
        $this->as(null, 'POST', '/auth/session', ['ticket' => $r->json('ticket'), 'device' => 'Safari sur iPhone'])->assertOk();
        $trusted = ['trusted' => $r->json('trusted')];
        $this->login($this->laura, $trusted)->assertJsonPath('step', 'done');
        $this->login($this->person('Mourad'), $trusted)->assertJsonPath('step', 'setup'); // il ne vaut que pour elle

        $phone = collect($this->as($this->token, 'GET', '/me/security')->assertJsonPath('devices.0.here', true)->json('devices'))->firstWhere('name', 'Safari sur iPhone');
        $this->as($this->token, 'DELETE', '/me/devices/'.$phone['id'])->assertNoContent();
        $this->login($this->laura, $trusted)->assertJsonPath('step', 'code');
    }

    public function test_changing_phone_asks_the_password_and_keeps_the_old_one_until_confirmed(): void
    {
        [$old] = $this->protect($this->laura);
        $this->as($this->token, 'POST', '/me/two-factor', ['password' => 'faux'])->assertStatus(422);
        $new = $this->as($this->token, 'POST', '/me/two-factor', ['password' => self::PASS])->assertOk()->json('secret');
        $this->as(null, 'POST', '/auth/code', ['ticket' => $this->login($this->laura)->json('ticket'), 'code' => $this->codeNow($old)])->assertOk();
        $this->as($this->token, 'POST', '/me/two-factor/confirm', ['code' => $this->codeNow($new)])->assertOk()->assertJsonCount(8, 'codes');
        $this->travel(1)->minutes();
        $this->as(null, 'POST', '/auth/code', ['ticket' => $this->login($this->laura)->json('ticket'), 'code' => $this->codeNow($old)])->assertStatus(422);
        $this->as($this->token, 'DELETE', '/me/two-factor', ['password' => self::PASS])->assertStatus(422); // obligatoire pour elle
        $this->as($this->token, 'POST', '/me/recovery-codes', ['password' => self::PASS])->assertOk()->assertJsonCount(8, 'codes');
    }

    public function test_an_apporteur_chooses_and_never_sees_the_team(): void
    {
        $anais = $this->person('Anais', Role::Apporteur);
        $this->login($anais)->assertJsonPath('step', 'done');
        $t = $this->signedIn($anais);
        $this->as($t, 'GET', '/team')->assertForbidden();
        $this->as($t, 'POST', '/team', ['name' => 'X', 'email' => 'x@example.test', 'role' => 'direction', 'password' => self::PASS])->assertForbidden();
        $this->as($t, 'POST', '/team/active', ['ids' => [$this->laura->id], 'active' => false])->assertForbidden();
        $this->as($t, 'POST', "/team/{$this->laura->id}/reset", ['password' => self::PASS])->assertForbidden();
        $this->protect($anais);
        $this->login($anais)->assertJsonPath('step', 'code');
        $this->as($t, 'DELETE', '/me/two-factor', ['password' => self::PASS])->assertNoContent();
        $this->login($anais)->assertJsonPath('step', 'done');
    }

    public function test_adding_an_administrator_asks_for_the_password(): void
    {
        $new = ['name' => 'Sam', 'email' => 'Sam@Example.test', 'role' => 'tech_admin'];
        $this->as($this->token, 'POST', '/team', $new)->assertStatus(422)->assertJsonValidationErrors('password');
        $r = $this->as($this->token, 'POST', '/team', $new + ['password' => self::PASS])->assertCreated()
            ->assertJsonPath('person.access', 'invited')->assertJsonPath('invite.first', true)->assertJsonPath('invite.hours', 168);
        $this->assertDatabaseMissing('users', ['access_token' => $r->json('invite.token')]);
        $this->as($this->token, 'POST', '/team', $new + ['password' => self::PASS])->assertStatus(422)->assertJsonValidationErrors('email');

        $r = $this->as($this->token, 'POST', '/team', ['name' => 'Karim', 'email' => 'karim@example.test', 'role' => 'apporteur', 'commission_rate_bp' => 800])->assertCreated();
        $this->assertSame(800, Apporteur::find($r->json('person.apporteur_id'))->commission_rate_bp);
        $this->as($this->token, 'POST', '/team', ['name' => 'Lea', 'email' => 'lea@example.test', 'role' => 'apporteur'])->assertStatus(422);
        Apporteur::create(['name' => 'Nina', 'email' => 'nina@example.test']);
        $this->as($this->token, 'POST', '/team', ['name' => 'Nina', 'email' => 'nina@example.test', 'role' => 'apporteur', 'commission_rate_bp' => 800])->assertStatus(422);
    }

    public function test_changing_an_email_or_a_role_asks_for_the_password_and_signs_out(): void
    {
        $m = $this->person('Mourad');
        $m->forceFill(['last_login_at' => now()])->save();
        $t = $this->signedIn($m);
        $this->as($this->token, 'PUT', "/team/{$m->id}", ['name' => 'Mourad B', 'email' => $m->email, 'role' => 'direction'])->assertOk()->assertJsonPath('told', null);
        $this->as($t, 'GET', '/me')->assertOk();
        $this->as($this->token, 'PUT', "/team/{$m->id}", ['name' => 'Mourad B', 'email' => 'm2@example.test', 'role' => 'direction'])->assertStatus(422);
        $this->as($this->token, 'PUT', "/team/{$m->id}", ['name' => 'Mourad B', 'email' => 'm2@example.test', 'role' => 'tech_admin', 'password' => self::PASS])
            ->assertOk()->assertJsonPath('told.to', ['mourad@example.test', 'm2@example.test']);
        $this->as($t, 'GET', '/me')->assertUnauthorized();
        $this->as($this->token, 'PUT', "/team/{$m->id}", ['name' => 'M', 'email' => 'm2@example.test', 'role' => 'apporteur', 'password' => self::PASS])->assertStatus(422);
        $this->as($this->token, 'PUT', "/team/{$this->laura->id}", ['name' => 'L', 'email' => 'l@example.test', 'role' => 'direction', 'password' => self::PASS])->assertStatus(422);
    }

    public function test_correcting_the_email_of_an_invited_person_sends_a_new_invitation(): void
    {
        $p = $this->as($this->token, 'POST', '/team', ['name' => 'Sami', 'email' => 'sammi@example.test', 'role' => 'direction', 'password' => self::PASS])->assertCreated();
        $old = $p->json('invite.token');
        $r = $this->as($this->token, 'PUT', '/team/'.$p->json('person.id'), ['name' => 'Sami', 'email' => 'sami@example.test', 'role' => 'direction', 'password' => self::PASS])
            ->assertOk()->assertJsonPath('told', null)->assertJsonPath('invite.email', 'sami@example.test')->assertJsonPath('person.access', 'invited');
        $this->assertNotSame($old, $r->json('invite.token'));
    }

    public function test_cutting_an_access_hands_the_work_over_and_can_be_undone(): void
    {
        $m = $this->person('Mourad');
        $t = $this->signedIn($m);
        $c = Contact::create(['last_name' => 'Girard', 'email' => 'g@example.test']);
        $trip = fn (string $status) => TripFile::create(['reference' => uniqid('GE-'), 'contact_id' => $c->id, 'owner_id' => $m->id, 'status' => $status, 'circuit' => 'Kenya', 'departure_on' => '2027-06-01', 'return_on' => '2027-06-10', 'total_cents' => 100]);
        $open = $trip('en_attente');
        $over = $trip('termine');
        $task = Task::create(['title' => 'Appeler', 'owner_id' => $m->id, 'status' => 'a_faire']);

        $this->as($this->token, 'GET', '/team')->assertJsonFragment(['work' => ['trips' => 1, 'requests' => 0, 'tasks' => 1]]);
        $this->as($this->token, 'POST', '/team/active', ['ids' => [$this->laura->id], 'active' => false])->assertStatus(422);
        $this->as($this->token, 'POST', '/team/active', ['ids' => [$m->id], 'active' => false, 'to' => $m->id])->assertStatus(422);
        $r = $this->as($this->token, 'POST', '/team/active', ['ids' => [$m->id], 'active' => false, 'to' => $this->laura->id])->assertOk();
        $this->as($t, 'GET', '/me')->assertUnauthorized();
        $this->login($m)->assertStatus(401);
        $this->assertSame([$this->laura->id, $m->id, $this->laura->id], [$open->fresh()->owner_id, $over->fresh()->owner_id, $task->fresh()->owner_id]);
        $this->as($this->token, 'POST', "/team/{$m->id}/link")->assertStatus(422);

        $this->as($this->token, 'POST', '/team/active', ['ids' => [$m->id], 'active' => true, 'to' => $this->laura->id, 'moved' => $r->json('moved')])->assertOk();
        $this->assertSame([$m->id, $m->id], [$open->fresh()->owner_id, $task->fresh()->owner_id]);
        $this->login($m)->assertOk();
    }

    public function test_cutting_an_apporteur_also_closes_their_file(): void
    {
        $anais = $this->person('Anais', Role::Apporteur);
        $this->as($this->token, 'POST', '/team/active', ['ids' => [$anais->id], 'active' => false])->assertOk();
        $this->assertFalse($anais->apporteur->fresh()->active);
        $this->as($this->token, 'POST', '/apporteurs/activate', ['ids' => [$anais->apporteur->id], 'active' => true])->assertOk();
        $this->assertTrue($anais->fresh()->active);
    }

    public function test_a_lost_phone_is_reset_and_redone_at_once(): void
    {
        $m = $this->person('Mourad');
        $this->protect($m);
        $t = $this->signedIn($m);
        $this->as($this->token, 'POST', "/team/{$m->id}/reset")->assertStatus(422);
        $this->as($this->token, 'POST', "/team/{$m->id}/reset", ['password' => self::PASS])->assertOk()->assertJsonPath('told.to', [$m->email]);
        $this->as($t, 'GET', '/me')->assertUnauthorized();
        $this->login($m)->assertJsonPath('step', 'setup')->assertJsonPath('later', null);
        $this->assertSame(1, ActivityLog::where('action', 'user.two_factor_reset')->where('user_id', $this->laura->id)->count());
    }

    public function test_a_forgotten_password_gives_a_short_link_and_keeps_the_code(): void
    {
        $key = ['X-Intake-Key' => self::KEY];
        $ask = fn (string $email) => $this->postJson('/api/intake/access/forgot', ['email' => $email], $key)->assertOk()->json('invite');
        $this->assertNull($ask('personne@example.test'));
        $this->laura->forceFill(['last_login_at' => now()])->save();
        $this->protect($this->laura);
        $this->assertSame(1, $ask('LAURA@example.test')['hours']);
        $token = $ask($this->laura->email)['token'];
        $new = ['token' => $token, 'password' => 'une-nouvelle-phrase', 'password_confirmation' => 'une-nouvelle-phrase'];
        $this->travel(61)->minutes();
        $this->postJson('/api/intake/access', $new, $key)->assertNotFound();
        $new['token'] = $ask($this->laura->email)['token'] ?? null;
        $this->assertNotNull($new['token']);
        foreach (range(1, 5) as $i) {
            $this->login($this->laura, [], 'faux');
        }
        $this->login($this->laura)->assertStatus(429);
        $this->postJson('/api/intake/access', $new, $key)->assertOk(); // rouvre aussi la connexion
        $this->as($this->token, 'GET', '/me')->assertUnauthorized(); // ses appareils sont déconnectés
        $this->login($this->laura, [], 'une-nouvelle-phrase')->assertJsonPath('step', 'code');
        $ask($this->laura->email);
        $ask($this->laura->email);
        $this->assertNull($ask($this->laura->email)); // trois par heure
    }

    public function test_changing_the_password_keeps_only_this_device(): void
    {
        $other = $this->signedIn($this->laura);
        $this->as($this->token, 'PUT', '/me/password', ['current_password' => self::PASS, 'password' => 'une-nouvelle-phrase', 'password_confirmation' => 'une-nouvelle-phrase'])->assertNoContent();
        $this->as($other, 'GET', '/me')->assertUnauthorized();
        $this->as($this->token, 'GET', '/me')->assertOk();
    }

    public function test_a_session_ends_after_eight_hours_without_use(): void
    {
        foreach (range(1, 5) as $i) {
            $this->travel(3)->hours(); // quinze heures de travail, sans pause de 8 h
            $this->as($this->token, 'GET', '/me')->assertOk();
        }
        $this->travel(7)->hours();
        $this->as($this->token, 'GET', '/me')->assertOk();
        $this->travel(8)->hours();
        $this->travel(1)->minutes();
        $this->as($this->token, 'GET', '/me')->assertUnauthorized();
    }

    /** Ce que le site reçoit pour l'email. */
    private function emailed(string $ticket, ?string $key = self::KEY): TestResponse
    {
        return $this->json('POST', '/api/intake/access/code', ['ticket' => $ticket], $key ? ['X-Intake-Key' => $key] : []);
    }

    private function byEmail(User $u): void
    {
        $t = $this->login($u)->json('ticket');
        $this->as(null, 'POST', '/auth/setup', ['ticket' => $t, 'by' => 'email', 'code' => $this->emailed($t)->json('code')])->assertOk();
        $this->travel(1)->minutes();
    }

    public function test_a_code_by_email_can_be_chosen_and_works_once_for_one_login(): void
    {
        $r = $this->login($this->laura)->assertJsonPath('step', 'setup')->assertJsonPath('to', 'l•••@example.test');
        $t = $r->json('ticket');
        $this->as(null, 'POST', '/auth/setup', ['ticket' => $t, 'by' => 'email', 'code' => '000000'])->assertStatus(422); // rien n'est encore parti
        $code = $this->emailed($t)->assertOk()->assertJsonPath('email', 'laura@example.test')->json('code');
        $this->as(null, 'POST', '/auth/setup', ['ticket' => $t, 'code' => $code])->assertStatus(422); // pas celui de l'application
        $this->as(null, 'POST', '/auth/setup', ['ticket' => $t, 'by' => 'email', 'code' => substr($code, 0, 3).' '.substr($code, 3)])->assertOk()->assertJsonPath('step', 'done')->assertJsonMissingPath('codes');
        $this->assertTrue($this->laura->fresh()->codeByEmail());
        $this->assertSame(1, ActivityLog::where('action', 'user.two_factor_email')->count());

        $this->travel(1)->minutes();
        $one = $this->login($this->laura)->assertJsonPath('step', 'code')->assertJsonPath('by', 'email')->assertJsonMissingPath('code')->json('ticket');
        $two = $this->login($this->laura)->json('ticket');
        $code = $this->emailed($one)->json('code');
        $this->assertStringNotContainsString($code, (string) DB::table('login_tickets')->whereNotNull('email_code')->value('email_code'));
        $this->as(null, 'POST', '/auth/code', ['ticket' => $two, 'code' => $code])->assertStatus(422); // une autre connexion
        $this->as(null, 'POST', '/auth/code', ['ticket' => $one, 'code' => $code, 'trust' => true])->assertOk()->assertJsonPath('step', 'done')->assertJsonStructure(['trusted']);
        $this->as(null, 'POST', '/auth/code', ['ticket' => $one, 'code' => $code])->assertStatus(410);
    }

    public function test_the_code_leaves_only_with_the_key_of_the_site(): void
    {
        $this->byEmail($this->laura);
        $t = $this->login($this->laura)->json('ticket');
        foreach ([null, 'wrong-key-wrong-key-wrong-key-0123'] as $key) {
            $this->assertNull($this->emailed($t, $key)->assertStatus(401)->json('code'));
        }
        $this->assertNull(DB::table('login_tickets')->where('token', hash('sha256', $t))->value('email_code'));
        $this->emailed('unknown')->assertStatus(410);
    }

    public function test_a_code_by_email_ends_after_ten_minutes_and_a_new_one_replaces_it(): void
    {
        $this->byEmail($this->laura);
        $t = $this->login($this->laura)->json('ticket');
        $old = $this->emailed($t)->json('code');
        $this->emailed($t)->assertStatus(429);
        $this->travel(9)->minutes();
        do {
            $new = $this->emailed($t)->assertOk()->json('code');
            $this->travel(46)->seconds();
        } while ($new === $old);
        $this->as(null, 'POST', '/auth/code', ['ticket' => $t, 'code' => $old])->assertStatus(422);
        $this->travel(8)->minutes(); // plus de 15 minutes après le mot de passe, moins de 10 après le code
        $this->as(null, 'POST', '/auth/code', ['ticket' => $t, 'code' => $new])->assertOk();

        $t = $this->login($this->laura)->json('ticket');
        $code = $this->emailed($t)->json('code');
        $this->travel(11)->minutes();
        $this->as(null, 'POST', '/auth/code', ['ticket' => $t, 'code' => $code])->assertStatus(422);
    }

    public function test_guessing_or_asking_too_often_is_stopped(): void
    {
        $this->byEmail($this->laura);
        $t = $this->login($this->laura)->json('ticket');
        $code = $this->emailed($t)->json('code');
        $wrong = $code === '111111' ? '222222' : '111111';
        foreach (range(1, 5) as $i) {
            $this->as(null, 'POST', '/auth/code', ['ticket' => $t, 'code' => $wrong])->assertStatus(422);
        }
        $this->as(null, 'POST', '/auth/code', ['ticket' => $t, 'code' => $code])->assertStatus(429);
        foreach (range(1, 8) as $i) {
            $this->emailed($this->login($this->laura)->json('ticket'))->assertOk();
        }
        $this->emailed($this->login($this->laura)->json('ticket'))->assertStatus(429);
    }

    public function test_an_application_is_never_bypassed_by_email(): void
    {
        $this->protect($this->laura);
        $t = $this->login($this->laura)->assertJsonPath('step', 'code')->assertJsonMissingPath('by')->json('ticket');
        $this->assertNull($this->emailed($t)->assertStatus(422)->json('code'));
        $this->as(null, 'POST', '/auth/setup', ['ticket' => $t, 'by' => 'email', 'code' => '000000'])->assertStatus(410);
    }

    public function test_changing_between_the_two_asks_the_password_and_the_new_code(): void
    {
        [$secret] = $this->protect($this->laura);
        $this->as($this->token, 'POST', '/me/two-factor/email')->assertStatus(422);
        $t = $this->as($this->token, 'POST', '/me/two-factor/email', ['password' => self::PASS])->assertOk()->json('ticket');
        $code = $this->emailed($t)->json('code');
        foreach (['code', 'setup'] as $step) { // ce ticket ne sert pas à entrer
            $this->as(null, 'POST', "/auth/$step", ['ticket' => $t, 'by' => 'email', 'code' => $code])->assertStatus(410);
        }
        $marc = $this->signedIn($this->person('Marc'));
        $this->as($marc, 'POST', '/me/two-factor/confirm', ['ticket' => $t, 'code' => $code])->assertStatus(410);
        $this->assertFalse($this->laura->fresh()->codeByEmail());
        $this->as($this->token, 'POST', '/me/two-factor/confirm', ['ticket' => $t, 'code' => $code])->assertOk();
        $this->as($this->token, 'GET', '/me/security')->assertJsonPath('two_factor.by', 'email')->assertJsonPath('two_factor.codes_left', 0);
        $this->assertNull($this->laura->fresh()->two_factor_secret);
        $this->as($this->token, 'POST', '/me/recovery-codes', ['password' => self::PASS])->assertStatus(422);

        $secret = $this->as($this->token, 'POST', '/me/two-factor', ['password' => self::PASS])->assertOk()->json('secret');
        $this->as($this->token, 'POST', '/me/two-factor/confirm', ['code' => $this->codeNow($secret)])->assertOk()->assertJsonCount(8, 'codes');
        $this->as($this->token, 'GET', '/me/security')->assertJsonPath('two_factor.by', 'app');
    }
}
