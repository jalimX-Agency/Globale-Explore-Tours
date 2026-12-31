<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\SiteMessage;
use App\Models\Task;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ApiTest extends TestCase
{
    use RefreshDatabase;

    private function user(Role $role, string $email, bool $withApporteur = false): User
    {
        $u = User::create(['name' => $email, 'email' => $email, 'password' => 'secret-pass-123', 'role' => $role]);
        if ($withApporteur) {
            Apporteur::create(['user_id' => $u->id, 'name' => $email]);
        }

        return $u->fresh();
    }

    public function test_login_returns_token_and_role(): void
    {
        $this->user(Role::Direction, 'mourad@get.fr');

        $setup = $this->postJson('/api/auth/login', ['email' => 'Mourad@get.fr', 'password' => 'secret-pass-123'])->assertOk()->assertJsonMissingPath('token');
        $done = $this->postJson('/api/auth/later', ['ticket' => $setup->json('ticket')])->assertOk();
        $this->postJson('/api/auth/session', ['ticket' => $done->json('ticket')])
            ->assertOk()->assertJsonPath('user.role', 'direction')->assertJsonStructure(['token']);
    }

    public function test_login_locks_after_five_failures(): void
    {
        $this->user(Role::Direction, 'mourad@get.fr');

        for ($left = 4; $left > 0; $left--) {
            $this->postJson('/api/auth/login', ['email' => 'mourad@get.fr', 'password' => 'bad'])->assertStatus(401)->assertJsonPath('left', $left);
        }
        $this->postJson('/api/auth/login', ['email' => 'mourad@get.fr', 'password' => 'bad'])->assertStatus(429)->assertJsonPath('minutes', 15);
        // Même avec le bon mot de passe, le compte est temporairement bloqué.
        $this->postJson('/api/auth/login', ['email' => 'mourad@get.fr', 'password' => 'secret-pass-123'])->assertStatus(429);
    }

    public function test_deactivated_user_cannot_login_nor_use_existing_token(): void
    {
        $u = $this->user(Role::Direction, 'off@get.fr');
        Sanctum::actingAs($u);
        $u->update(['active' => false]);

        $this->getJson('/api/me')->assertForbidden();
        $this->postJson('/api/auth/login', ['email' => 'off@get.fr', 'password' => 'secret-pass-123'])->assertStatus(401);
    }

    public function test_api_requires_authentication(): void
    {
        $this->getJson('/api/contacts')->assertUnauthorized();
        $this->getJson('/api/dashboard')->assertUnauthorized();
    }

    public function test_apporteur_cannot_reach_other_contacts_even_by_changing_the_url(): void
    {
        $anais = $this->user(Role::Apporteur, 'anais@get.fr', true);
        $marjorie = $this->user(Role::Apporteur, 'marjorie@get.fr', true);
        $mine = Contact::create(['last_name' => 'Mien', 'email' => 'm@a.fr', 'apporteur_id' => $anais->apporteur->id]);
        $theirs = Contact::create(['last_name' => 'Leur', 'email' => 'l@a.fr', 'apporteur_id' => $marjorie->apporteur->id]);

        Sanctum::actingAs($anais);

        $this->getJson('/api/contacts')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $mine->id);
        $this->getJson("/api/contacts/{$mine->id}")->assertOk();
        $this->getJson("/api/contacts/{$theirs->id}")->assertForbidden();
        $this->patchJson("/api/contacts/{$theirs->id}", ['last_name' => 'Hack'])->assertForbidden();
        $this->deleteJson("/api/contacts/{$mine->id}")->assertForbidden();
        $this->assertNull($mine->fresh()->archived_at);
    }

    public function test_apporteur_cannot_attach_request_to_foreign_contact_nor_reassign_owner(): void
    {
        $anais = $this->user(Role::Apporteur, 'anais@get.fr', true);
        $marjorie = $this->user(Role::Apporteur, 'marjorie@get.fr', true);
        $theirs = Contact::create(['last_name' => 'Leur', 'email' => 'l@a.fr', 'apporteur_id' => $marjorie->apporteur->id]);

        Sanctum::actingAs($anais);
        $this->postJson('/api/requests', ['contact_id' => $theirs->id])->assertForbidden();

        // Création : l'apporteur est forcément le propriétaire, même s'il en désigne un autre.
        $res = $this->postJson('/api/contacts', ['last_name' => 'Nouveau', 'email' => 'n@a.fr', 'apporteur_id' => $marjorie->apporteur->id])
            ->assertCreated();
        $this->assertSame($anais->apporteur->id, $res->json('apporteur_id'));
    }

    public function test_duplicate_warning_hides_the_existing_record_from_apporteur(): void
    {
        $anais = $this->user(Role::Apporteur, 'anais@get.fr', true);
        $admin = $this->user(Role::Direction, 'mourad@get.fr');
        $existing = Contact::create(['last_name' => 'Dupont', 'email' => 'jean@a.fr']);

        Sanctum::actingAs($anais);
        $this->postJson('/api/contacts', ['last_name' => 'Dupont', 'email' => 'JEAN@a.fr'])
            ->assertStatus(409)->assertJsonPath('duplicate', true)->assertJsonPath('duplicate_id', null);

        Sanctum::actingAs($admin);
        $this->postJson('/api/contacts', ['last_name' => 'Dupont', 'email' => 'jean@a.fr'])
            ->assertStatus(409)->assertJsonPath('duplicate_id', $existing->id);
        $this->postJson('/api/contacts', ['last_name' => 'Dupont', 'email' => 'jean@a.fr', 'force' => true])->assertCreated();
    }

    public function test_request_defaults_a_follow_up_and_pipeline_rules_apply(): void
    {
        $admin = $this->user(Role::Direction, 'mourad@get.fr');
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr']);
        Sanctum::actingAs($admin);

        $id = $this->postJson('/api/requests', ['contact_id' => $c->id, 'destination' => 'Maroc'])
            ->assertCreated()->assertJsonPath('stage', 'nouveau')->json('id');
        $this->assertNotNull(TravelRequest::find($id)->next_follow_up_at); // RG8

        $this->patchJson("/api/requests/$id", ['next_follow_up_at' => null])->assertStatus(422);
        $this->postJson("/api/requests/$id/stage", ['stage' => 'gagne'])->assertStatus(422);
        $this->postJson("/api/requests/$id/stage", ['stage' => 'perdu'])->assertStatus(422); // motif obligatoire
        $this->postJson("/api/requests/$id/stage", ['stage' => 'a_contacter'])->assertOk()->assertJsonPath('stage', 'a_contacter');
        $this->postJson("/api/requests/$id/stage", ['stage' => 'perdu', 'lost_reason' => 'prix'])->assertOk();
    }

    public function test_dashboard_never_exposes_revenue_to_apporteur(): void
    {
        $anais = $this->user(Role::Apporteur, 'anais@get.fr', true);
        $admin = $this->user(Role::Direction, 'mourad@get.fr');
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr', 'apporteur_id' => $anais->apporteur->id]);
        TripFile::create(['reference' => 'GE-20260101-0001', 'contact_id' => $c->id, 'apporteur_id' => $anais->apporteur->id, 'status' => 'confirme', 'total_cents' => 200000]);
        TripFile::create(['reference' => 'GE-20260101-0002', 'contact_id' => $c->id, 'status' => 'confirme', 'total_cents' => 500000]);

        Sanctum::actingAs($anais);
        $res = $this->getJson('/api/dashboard')->assertOk();
        $this->assertArrayNotHasKey('revenue_cents', $res->json());
        $this->assertSame(20000, $res->json('my_commission_cents')); // 10 % de son seul dossier
        $this->assertSame(1, $res->json('clients'));

        Sanctum::actingAs($admin);
        $res = $this->getJson('/api/dashboard')->assertOk();
        $this->assertSame(700000, $res->json('revenue_cents'));
        $this->assertArrayNotHasKey('my_commission_cents', $res->json());
    }

    public function test_dashboard_counts_match_the_requests(): void
    {
        $admin = $this->user(Role::Direction, 'mourad@get.fr');
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr']);
        // nouveau (no follow-up), a_contacter (follow-up planned), gagne (closed, no follow-up: not an alert)
        TravelRequest::create(['contact_id' => $c->id, 'stage' => 'nouveau']);
        TravelRequest::create(['contact_id' => $c->id, 'stage' => 'a_contacter', 'next_follow_up_at' => now()->addDay()]);
        TravelRequest::create(['contact_id' => $c->id, 'stage' => 'gagne']);

        Sanctum::actingAs($admin);
        $res = $this->getJson('/api/dashboard')->assertOk();

        $this->assertSame(2, $res->json('active_prospects'));
        $this->assertSame(1, $res->json('missing_follow_up'));
        $counts = collect($res->json('by_stage'))->pluck('count', 'value');
        $this->assertSame(1, $counts['nouveau']);
        $this->assertSame(1, $counts['a_contacter']);
        $this->assertSame(1, $counts['gagne']);
        $this->assertSame(0, $counts['perdu']);
    }

    public function test_token_last_used_is_not_rewritten_on_every_request(): void
    {
        $u = $this->user(Role::Direction, 'mourad@get.fr');
        $token = $u->createToken('t')->plainTextToken;

        $this->withToken($token)->getJson('/api/dashboard')->assertOk();
        $first = $u->tokens()->first()->last_used_at;
        $this->assertNotNull($first);

        $this->travel(2)->minutes();
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/dashboard')->assertOk();
        $this->assertTrue($u->tokens()->first()->last_used_at->equalTo($first), 'written again within 5 minutes');

        $this->travel(10)->minutes();
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/dashboard')->assertOk();
        $this->assertTrue($u->tokens()->first()->last_used_at->greaterThan($first), 'stale value must refresh');
    }

    public function test_contact_list_filters_counts_and_marks_clients(): void
    {
        $admin = $this->user(Role::Direction, 'mourad@get.fr');
        $client = Contact::create(['last_name' => 'Client', 'email' => 'c@a.fr']);
        TripFile::create(['reference' => 'GE-20260101-0009', 'contact_id' => $client->id, 'status' => 'confirme', 'total_cents' => 100]);
        $prospect = Contact::create(['last_name' => 'Prospect', 'email' => 'p@a.fr']);
        TravelRequest::create(['contact_id' => $prospect->id, 'stage' => 'nouveau', 'destination' => 'Japon']);
        Contact::create(['last_name' => 'Autre', 'phone' => '+212600000001']);

        Sanctum::actingAs($admin);
        $res = $this->getJson('/api/contacts')->assertOk();
        $this->assertSame(['all' => 3, 'prospects' => 1, 'clients' => 1, 'sans_relance' => 1, 'a_relancer' => 0, 'archives' => 0], $res->json('meta.counts'));
        $this->assertSame('client', collect($res->json('data'))->firstWhere('id', $client->id)['state']);

        $this->getJson('/api/contacts?filter=prospects')->assertJsonCount(1, 'data')->assertJsonPath('data.0.destination', 'Japon');
        $this->getJson('/api/contacts?filter=clients')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $client->id);
        // a text search must not match every record that has a phone number
        $this->getJson('/api/contacts?q=prosp')->assertJsonCount(1, 'data');
    }

    public function test_a_won_request_makes_a_client_everywhere(): void
    {
        $won = Contact::create(['last_name' => 'Gagne', 'email' => 'g@a.fr']);
        TravelRequest::create(['contact_id' => $won->id, 'stage' => 'gagne']);
        $lost = Contact::create(['last_name' => 'Perdu', 'email' => 'x@a.fr']);
        TravelRequest::create(['contact_id' => $lost->id, 'stage' => 'perdu']);
        $archived = Contact::create(['last_name' => 'Archive', 'email' => 'z@a.fr', 'archived_at' => now()]);
        TravelRequest::create(['contact_id' => $archived->id, 'stage' => 'gagne']);

        Sanctum::actingAs($this->user(Role::Direction, 'mourad@get.fr'));
        $this->getJson('/api/dashboard')->assertJsonPath('clients', 1);
        $this->getJson("/api/contacts/{$won->id}")->assertJsonPath('state', 'client');
        $this->getJson("/api/contacts/{$lost->id}")->assertJsonPath('state', 'contact');
        $list = $this->getJson('/api/contacts?filter=clients')->assertJsonCount(1, 'data')->assertJsonPath('data.0.state', 'client');
        $this->assertSame(1, $list->json('meta.counts.clients'));

        // Un client qui redemande un voyage reste un client, dans un seul onglet.
        TravelRequest::create(['contact_id' => $won->id, 'stage' => 'nouveau']);
        $this->getJson('/api/contacts?filter=prospects')->assertJsonCount(0, 'data');
        $this->getJson('/api/contacts?filter=clients')->assertJsonCount(1, 'data')->assertJsonPath('data.0.stage', 'nouveau');
    }

    public function test_dashboard_lists_every_follow_up_due_and_the_coming_week(): void
    {
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr', 'phone' => '+33612345678']);
        $follow = fn ($at) => TravelRequest::create(['contact_id' => $c->id, 'next_follow_up_at' => $at])->id;
        $ids = [];
        for ($i = 12; $i > 0; $i--) {
            $ids[] = $follow(now()->subDays($i));
        }
        $ids[] = $follow(now()->endOfDay()->subMinute());
        $ids[] = $follow(now()->addDays(3));
        $follow(now()->addDays(20));

        Sanctum::actingAs($this->user(Role::Direction, 'mourad@get.fr'));
        $res = $this->getJson('/api/dashboard')->assertOk()->assertJsonPath('follow_ups_due', 1)->assertJsonPath('upcoming_follow_ups.0.phone', '+33612345678');
        $this->assertSame($ids, array_column($res->json('upcoming_follow_ups'), 'id'));
        $this->assertSame(1, $this->getJson('/api/contacts')->json('meta.counts.a_relancer'));
    }

    public function test_inbox_counts_are_for_admins_and_count_what_is_untreated(): void
    {
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr']);
        TravelRequest::create(['contact_id' => $c->id, 'source' => 'site']);
        TravelRequest::create(['contact_id' => $c->id, 'source' => 'site', 'stage' => 'a_contacter']);
        TravelRequest::create(['contact_id' => $c->id, 'source' => 'email']);
        SiteMessage::create(['name' => 'B', 'email' => 'b@a.fr', 'message' => 'x', 'received_at' => now()]);
        SiteMessage::create(['name' => 'B', 'email' => 'b@a.fr', 'message' => 'x', 'received_at' => now(), 'read' => true]);

        Sanctum::actingAs($this->user(Role::Direction, 'mourad@get.fr'));
        $this->getJson('/api/inbox-counts')->assertExactJson(['requests' => 1, 'messages' => 1]);
        Sanctum::actingAs($this->user(Role::Apporteur, 'anais@get.fr', true));
        $this->getJson('/api/inbox-counts')->assertForbidden();
    }

    public function test_a_finished_task_can_be_reopened_by_its_owner_only(): void
    {
        $owner = $this->user(Role::Apporteur, 'anais@get.fr', true);
        $task = Task::create(['title' => 'Appeler', 'owner_id' => $owner->id]);

        Sanctum::actingAs($owner);
        $this->postJson("/api/tasks/{$task->id}/complete")->assertJsonPath('status', 'terminee');
        $this->postJson("/api/tasks/{$task->id}/reopen")->assertJsonPath('status', 'a_faire');
        Sanctum::actingAs($this->user(Role::Apporteur, 'autre@get.fr', true));
        $this->postJson("/api/tasks/{$task->id}/reopen")->assertForbidden();
    }

    public function test_contact_history_shows_stage_moves_without_raw_values(): void
    {
        $admin = $this->user(Role::Direction, 'mourad@get.fr');
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr']);
        Sanctum::actingAs($admin);
        $id = $this->postJson('/api/requests', ['contact_id' => $c->id])->json('id');
        $this->postJson("/api/requests/$id/stage", ['stage' => 'a_contacter'])->assertOk();

        $history = $this->getJson("/api/contacts/{$c->id}")->assertOk()->json('history');
        $this->assertSame('request.stage', $history[0]['action']);
        $this->assertSame(['Nouveau', 'À contacter'], [$history[0]['from'], $history[0]['to']]);
        $this->assertSame(['id', 'action', 'by', 'at', 'from', 'to', 'label', 'note', 'about'], array_keys($history[0]));
        $this->assertSame([null, null], [$history[0]['label'], $history[0]['note']]);
    }

    public function test_password_change_needs_the_current_one_and_signs_out_other_devices(): void
    {
        $u = $this->user(Role::Direction, 'admin@get.fr');
        $u->update(['password' => 'ancien-mot-de-passe']);
        $other = $u->createToken('autre')->accessToken;
        $token = $u->createToken('ici')->plainTextToken;
        $body = ['current_password' => 'faux', 'password' => 'nouveau-mot-de-passe', 'password_confirmation' => 'nouveau-mot-de-passe'];

        $this->withToken($token)->putJson('/api/me/password', $body)->assertStatus(422);
        $this->withToken($token)->putJson('/api/me/password', ['current_password' => 'ancien-mot-de-passe'] + $body)->assertNoContent();

        $this->assertTrue(Hash::check('nouveau-mot-de-passe', $u->fresh()->password));
        $this->assertNull($u->tokens()->find($other->id));
        $this->assertSame(1, $u->tokens()->count());
    }

    public function test_ensure_admin_creates_once_and_never_resets_the_password(): void
    {
        putenv('CRM_ADMIN_PASSWORD=premier-mot-de-passe');
        $this->artisan('crm:ensure-admin')->assertSuccessful();
        $hash = User::where('email', 'admin@globaleexploretours.com')->value('password');
        putenv('CRM_ADMIN_PASSWORD=autre-mot-de-passe-long');
        $this->artisan('crm:ensure-admin')->assertSuccessful();
        $this->assertSame($hash, User::where('email', 'admin@globaleexploretours.com')->value('password'));
        putenv('CRM_ADMIN_PASSWORD');
    }

    public function test_tasks_are_private_to_their_owner(): void
    {
        $anais = $this->user(Role::Apporteur, 'anais@get.fr', true);
        $marjorie = $this->user(Role::Apporteur, 'marjorie@get.fr', true);

        Sanctum::actingAs($marjorie);
        $taskId = $this->postJson('/api/tasks', ['title' => 'Appeler M. Dupont'])->assertCreated()->json('id');

        Sanctum::actingAs($anais);
        $this->getJson('/api/tasks')->assertOk()->assertJsonCount(0);
        $this->postJson("/api/tasks/$taskId/complete")->assertForbidden();

        Sanctum::actingAs($marjorie);
        $this->postJson("/api/tasks/$taskId/complete")->assertOk()->assertJsonPath('status', 'terminee');
    }

    public function test_admin_archives_instead_of_deleting(): void
    {
        $admin = $this->user(Role::Direction, 'mourad@get.fr');
        $c = Contact::create(['last_name' => 'A', 'email' => 'a@a.fr']);

        Sanctum::actingAs($admin);
        $this->deleteJson("/api/contacts/{$c->id}")->assertNoContent();

        $this->assertNotNull($c->fresh()->archived_at); // RG2 : archivé, pas supprimé
        $this->getJson('/api/contacts')->assertJsonCount(0, 'data');
    }
}
