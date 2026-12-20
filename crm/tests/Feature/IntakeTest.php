<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Contact;
use App\Models\SiteMessage;
use App\Models\TravelRequest;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class IntakeTest extends TestCase
{
    use RefreshDatabase;

    private const KEY = 'test-intake-key-test-intake-key-0123';

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.intake.key' => self::KEY]);
    }

    private function send(string $kind, array $data, string $key = self::KEY)
    {
        return $this->postJson("/api/intake/$kind", $data, ['X-Intake-Key' => $key]);
    }

    private function booking(array $over = []): array
    {
        return $over + [
            'uid' => 'site:a', 'first_name' => 'Jeanne', 'last_name' => 'Martin', 'email' => 'Jeanne@example.com',
            'phone' => '+212 600 000 000', 'language' => 'fr', 'tour_name' => 'Villes impériales', 'adults' => 2,
            'children' => 1, 'budget' => '1000-2500 EUR', 'message' => 'Bonjour',
        ];
    }

    private function message(array $over = []): array
    {
        return $over + [
            'uid' => 'site:m', 'name' => 'Paul Durand', 'email' => 'paul@example.com', 'phone' => '0600000000',
            'subject' => 'Question', 'message' => 'Bonjour',
        ];
    }

    private function actAs(Role $role): void
    {
        Sanctum::actingAs(User::create(['name' => 'x', 'email' => $role->value.'@get.fr', 'password' => 'secret-pass-123', 'role' => $role])->fresh());
    }

    public function test_intake_needs_the_shared_key(): void
    {
        $this->send('requests', $this->booking(), 'wrong')->assertUnauthorized();
        config(['services.intake.key' => '']);
        $this->send('requests', $this->booking(), '')->assertStatus(503);
        $this->assertSame(0, Contact::count());
    }

    public function test_the_site_can_ask_what_is_still_missing(): void
    {
        $this->send('requests', $this->booking())->assertCreated();

        $this->send('missing', ['uids' => ['site:a', 'site:z']])->assertOk()->assertExactJson(['missing' => ['site:z']]);
    }

    public function test_a_site_request_creates_a_prospect_with_a_follow_up(): void
    {
        $this->send('requests', $this->booking())->assertCreated();

        $r = TravelRequest::with('contact')->sole();
        $this->assertSame('nouveau', $r->stage->value);
        $this->assertSame('site', $r->source);
        $this->assertSame(3, $r->travelers_count);
        $this->assertNull($r->owner_id);
        $this->assertNotNull($r->next_follow_up_at);
        $this->assertStringContainsString('Villes impériales', $r->notes);
        $this->assertNotNull($r->contact->consent_at);
    }

    public function test_resending_never_duplicates_nor_revives_a_deleted_request(): void
    {
        $this->send('requests', $this->booking())->assertCreated();
        $this->send('requests', $this->booking())->assertOk()->assertJsonPath('created', false);
        $this->assertSame(1, TravelRequest::count());

        TravelRequest::sole()->delete();
        $this->send('requests', $this->booking())->assertOk();
        $this->assertSame(0, TravelRequest::count());
    }

    public function test_a_known_person_keeps_one_record(): void
    {
        $this->send('requests', $this->booking())->assertCreated();
        Contact::sole()->forceFill(['archived_at' => now()])->save();
        $this->send('requests', $this->booking(['uid' => 'site:b', 'email' => 'jeanne@EXAMPLE.com']))->assertCreated();

        $this->assertSame(1, Contact::count());
        $this->assertSame(2, TravelRequest::count());
        $this->assertNull(Contact::sole()->archived_at);
    }

    public function test_imported_history_keeps_its_status_and_date(): void
    {
        $this->send('requests', $this->booking(['status' => 'cancelled', 'received_at' => '2026-03-01T10:00:00Z']))->assertCreated();

        $r = TravelRequest::sole();
        $this->assertSame('perdu', $r->stage->value);
        $this->assertNull($r->next_follow_up_at);
        $this->assertSame('2026-03-01', $r->created_at->toDateString());
    }

    public function test_a_message_becomes_a_request_only_on_demand_and_only_once(): void
    {
        $this->send('messages', $this->message())->assertCreated();
        $this->assertSame(0, TravelRequest::count());

        $this->actAs(Role::Direction);
        $id = SiteMessage::sole()->id;
        $this->postJson("/api/messages/$id/request")->assertOk()->assertJsonPath('read', true);
        $this->postJson("/api/messages/$id/request")->assertOk();

        $this->assertSame(1, TravelRequest::count());
        $this->assertSame('Durand', Contact::sole()->last_name);
    }

    public function test_admins_manage_messages_and_apporteurs_do_not_see_them(): void
    {
        $this->send('messages', $this->message())->assertCreated();
        $id = SiteMessage::sole()->id;

        $this->actAs(Role::Apporteur);
        $this->getJson('/api/messages')->assertForbidden();
        $this->deleteJson("/api/messages/$id")->assertForbidden();

        $this->actAs(Role::Direction);
        $this->getJson('/api/messages')->assertOk()->assertJsonPath('meta.unread', 1);
        $this->patchJson("/api/messages/$id", ['read' => true])->assertOk()->assertJsonPath('read', true);
        $this->deleteJson("/api/messages/$id")->assertNoContent();
        $this->send('messages', $this->message())->assertOk();
        $this->assertSame(0, SiteMessage::count());
    }

    public function test_site_requests_can_be_listed_and_deleted_by_an_admin_only(): void
    {
        $this->send('requests', $this->booking())->assertCreated();
        $id = TravelRequest::sole()->id;

        $this->actAs(Role::Apporteur);
        $this->deleteJson("/api/requests/$id")->assertForbidden();

        $this->actAs(Role::Direction);
        $this->getJson('/api/requests?source=site&sort=recent')->assertOk()
            ->assertJsonPath('data.0.contact_email', 'Jeanne@example.com')->assertJsonPath('meta.total', 1);
        $this->deleteJson("/api/requests/$id")->assertNoContent();
    }
}
