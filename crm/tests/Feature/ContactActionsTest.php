<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Exchange;
use App\Models\Quote;
use App\Models\SiteMessage;
use App\Models\TravelRequest;
use App\Models\TripFile;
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

    public function test_permanent_delete_takes_requests_quotes_and_files_but_keeps_paid_contacts(): void
    {
        $this->actAs(Role::Direction);
        $gone = $this->prospect('Parti', 0);
        $quoted = $this->prospect('Devis', 0);
        $quote = Quote::create(['travel_request_id' => $quoted->travelRequests()->first()->id, 'subject' => 's']);
        $quote->forceFill(['status' => 'envoye'])->saveQuietly();
        $quote->newVersion();
        TripFile::create(['reference' => 'D-1', 'contact_id' => $quoted->id, 'quote_id' => $quote->id]);
        $paid = $this->prospect('Payé', 0);
        TripFile::create(['reference' => 'D-2', 'contact_id' => $paid->id, 'paid_cents' => 100]);
        SiteMessage::create(['name' => 'Parti', 'email' => 'parti@example.com', 'message' => 'm', 'received_at' => now(), 'contact_id' => $gone->id]);
        $this->postJson("/api/contacts/{$gone->id}/exchanges", ['outcome' => 'abouti', 'body' => 'x'])->assertNoContent();

        $this->getJson("/api/contacts/deletion?ids={$gone->id},{$quoted->id},{$paid->id}")->assertOk()
            ->assertExactJson(['requests' => 2, 'quotes' => 1, 'sent' => 1, 'files' => 1, 'documents' => 0, 'kept' => ['Payé']]);
        $this->postJson('/api/contacts/bulk', ['ids' => [$gone->id, $quoted->id, $paid->id], 'action' => 'delete'])
            ->assertOk()->assertExactJson(['done' => 2, 'kept' => ['Payé']]);

        $this->assertSame(['Payé'], Contact::pluck('last_name')->all());
        $this->assertSame([0, 1], [Quote::count(), TripFile::count()]);
        // Le numéro reçu par le client n'est jamais redonné à un autre.
        $next = Quote::create(['travel_request_id' => $paid->travelRequests()->first()->id, 'subject' => 's']);
        $this->assertStringEndsWith('-0002', $next->reference);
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
        $this->getJson("/api/contacts/deletion?ids={$c->id}")->assertForbidden();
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

    public function test_a_note_belongs_to_its_trip_and_moves_it_forward_but_never_back(): void
    {
        $this->actAs(Role::Direction);
        $c = $this->prospect('Martin', 1);
        $first = $c->travelRequests()->first();
        $first->update(['stage' => 'nouveau', 'destination' => 'Japon']);
        $other = TravelRequest::create(['contact_id' => $c->id, 'destination' => 'Kenya', 'stage' => 'nouveau']);
        $url = "/api/contacts/{$c->id}/exchanges";

        $this->postJson($url, ['outcome' => 'note', 'body' => 'x', 'request_id' => $first->id])->assertNoContent();
        $this->assertSame('nouveau', $first->fresh()->stage->value);
        $this->postJson($url, ['outcome' => 'sans_reponse', 'request_id' => $first->id])->assertNoContent();
        $this->assertSame('a_contacter', $first->fresh()->stage->value);
        $this->postJson($url, ['outcome' => 'abouti', 'request_id' => $first->id])->assertNoContent();
        $this->postJson($url, ['outcome' => 'sans_reponse', 'request_id' => $first->id])->assertNoContent();
        $this->assertSame(['en_discussion', 'nouveau'], [$first->fresh()->stage->value, $other->fresh()->stage->value]);
        $this->assertTrue($first->fresh()->next_follow_up_at->isFuture()); // sans date choisie, le rappel ne change pas

        $this->postJson("/api/requests/{$other->id}/stage", ['stage' => 'perdu', 'lost_reason' => 'Prix'])->assertOk();
        $history = collect($this->getJson("/api/contacts/{$c->id}")->json('history'));
        $this->assertSame(['Japon'], $history->where('action', 'exchange')->pluck('about')->unique()->values()->all());
        $lost = $history->firstWhere('to', 'Perdu');
        $this->assertSame(['Kenya', 'Prix'], [$lost['about'], $lost['note']]);

        // Une note sur le voyage d'un autre client ne s'y attache pas.
        $stranger = $this->prospect('Autre', 1)->travelRequests()->first();
        $this->postJson($url, ['outcome' => 'abouti', 'request_id' => $stranger->id])->assertNoContent();
        $this->assertDatabaseMissing('exchanges', ['travel_request_id' => $stranger->id]);
    }
}
