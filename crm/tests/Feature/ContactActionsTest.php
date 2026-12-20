<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Exchange;
use App\Models\Quote;
use App\Models\SiteMessage;
use App\Models\TravelRequest;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ContactActionsTest extends TestCase
{
    use RefreshDatabase;

    private function actAs(Role $role): User
    {
        $user = User::create(['name' => 'x', 'email' => $role->value.'@get.fr', 'password' => 'secret-pass-123', 'role' => $role])->fresh();
        Sanctum::actingAs($user);

        return $user;
    }

    private function prospect(string $name, int $days): Contact
    {
        $c = Contact::create(['last_name' => $name, 'email' => strtolower($name).'@example.com']);
        TravelRequest::create(['contact_id' => $c->id, 'next_follow_up_at' => now()->addDays($days)]);

        return $c;
    }

    private function names(string $filter): array
    {
        return array_column($this->getJson("/api/contacts?filter=$filter")->assertOk()->json('data'), 'last_name');
    }

    public function test_to_call_list_puts_the_latest_first_and_leaves_out_the_future(): void
    {
        $this->actAs(Role::Direction);
        $this->prospect('Hier', -1);
        $this->prospect('Plustard', 4);
        $this->prospect('Ancien', -5);

        $this->assertSame(['Ancien', 'Hier'], $this->names('a_relancer'));
    }

    public function test_archive_hides_the_contact_and_its_request_and_restore_brings_them_back(): void
    {
        $this->actAs(Role::Direction);
        $c = $this->prospect('Martin', 0);

        $this->postJson('/api/contacts/bulk', ['ids' => [$c->id], 'action' => 'archive'])->assertOk()->assertJson(['done' => 1]);
        $this->assertSame([], $this->names('tous'));
        $this->assertSame(['Martin'], $this->names('archives'));
        $this->assertSame(0, $this->getJson('/api/requests')->json('meta.total'));

        $this->postJson('/api/contacts/bulk', ['ids' => [$c->id], 'action' => 'restore'])->assertOk();
        $this->assertSame(['Martin'], $this->names('tous'));
        $this->assertSame(1, $this->getJson('/api/requests')->json('meta.total'));
    }

    public function test_permanent_delete_erases_personal_data_but_keeps_quoted_contacts(): void
    {
        $this->actAs(Role::Direction);
        $gone = $this->prospect('Parti', 0);
        $quoted = $this->prospect('Devis', 0);
        Quote::create(['travel_request_id' => $quoted->travelRequests()->first()->id, 'reference' => 'GE-1', 'subject' => 's']);
        SiteMessage::create(['name' => 'Parti', 'email' => 'parti@example.com', 'message' => 'm', 'received_at' => now(), 'contact_id' => $gone->id]);
        $this->postJson("/api/contacts/{$gone->id}/exchanges", ['outcome' => 'abouti', 'body' => 'x'])->assertNoContent();

        $this->postJson('/api/contacts/bulk', ['ids' => [$gone->id, $quoted->id], 'action' => 'delete'])
            ->assertOk()->assertExactJson(['done' => 1, 'kept' => ['Devis']]);

        $this->assertSame(['Devis'], Contact::pluck('last_name')->all());
        $this->assertSame(1, TravelRequest::count());
        $this->assertSame(0, SiteMessage::count() + Exchange::count());
    }

    public function test_only_administrators_can_archive_or_delete(): void
    {
        $user = $this->actAs(Role::Apporteur);
        $apporteur = Apporteur::create(['user_id' => $user->id, 'name' => 'x']);
        $c = Contact::create(['last_name' => 'Mien', 'email' => 'm@example.com', 'apporteur_id' => $apporteur->id]);

        foreach (['archive', 'delete'] as $action) {
            $this->postJson('/api/contacts/bulk', ['ids' => [$c->id], 'action' => $action])->assertForbidden();
        }
        $this->assertNull($c->fresh()->archived_at);
    }

    public function test_logging_a_call_saves_the_note_and_the_next_follow_up_together(): void
    {
        $this->actAs(Role::Direction);
        $c = $this->prospect('Martin', -2);
        $r = $c->travelRequests()->first();

        $this->postJson("/api/contacts/{$c->id}/exchanges", [
            'outcome' => 'sans_reponse', 'body' => 'Rappeler après 18 h', 'request_id' => $r->id, 'next_follow_up_at' => now()->addDays(3)->toDateTimeString(),
        ])->assertNoContent();

        $this->assertTrue($r->fresh()->next_follow_up_at->isFuture());
        $entry = collect($this->getJson("/api/contacts/{$c->id}")->json('history'))->firstWhere('action', 'exchange');
        $this->assertSame(['Pas de réponse', 'Rappeler après 18 h'], [$entry['label'], $entry['note']]);
        $this->postJson("/api/contacts/{$c->id}/exchanges", [])->assertStatus(422);
    }
}
