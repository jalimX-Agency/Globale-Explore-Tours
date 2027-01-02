<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\Quote;
use App\Models\Task;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class VoyageTest extends TestCase
{
    use RefreshDatabase;

    private function actAs(Role $role = Role::Direction, string $email = 'laura@get.fr'): User
    {
        $user = User::create(['name' => explode('@', $email)[0], 'email' => $email, 'password' => 'secret-pass-123', 'role' => $role])->fresh();
        Sanctum::actingAs($user);

        return $user;
    }

    private function request(): TravelRequest
    {
        $c = Contact::create(['first_name' => 'Claire', 'last_name' => 'Lemoine', 'email' => 'claire@example.test']);

        return TravelRequest::create(['contact_id' => $c->id, 'destination' => 'Maroc', 'stage' => 'en_discussion']);
    }

    private function sold(): TripFile
    {
        $q = Quote::create(['travel_request_id' => $this->request()->id, 'subject' => 'Séjour', 'destination' => 'Maroc', 'departure_on' => today()->addMonths(3), 'return_on' => today()->addMonths(3)->addWeek(), 'travelers_count' => 2, 'total_cents' => 300000]);
        $q->lines()->create(['label' => 'Séjour', 'quantity' => 1, 'unit_price_cents' => 300000]);
        $q->markSent();

        return $q->fresh()->accept();
    }

    public function test_a_sold_trip_goes_whole_and_the_client_stays(): void
    {
        $this->actAs();
        $f = $this->sold();
        $this->deleteJson("/api/trip-files/{$f->id}/voyage")->assertOk();
        $this->assertSame([0, 0, 0, 1], [TripFile::count(), Quote::count(), TravelRequest::count(), Contact::count()]);
        $this->assertEqualsCanonicalizing(['trip.deleted', 'quote.erased', 'request.deleted'], ActivityLog::whereIn('action', ['trip.deleted', 'quote.erased', 'request.deleted'])->pluck('action')->all());
    }

    public function test_a_trip_not_yet_sold_goes_with_its_quotes_and_reminders(): void
    {
        $user = $this->actAs();
        $r = $this->request();
        Quote::create(['travel_request_id' => $r->id, 'subject' => 'Séjour', 'total_cents' => 100000]);
        $t = new Task(['title' => 'Rappeler', 'owner_id' => $user->id, 'due_at' => now()]);
        $t->taskable()->associate($r)->save();
        $this->deleteJson("/api/requests/{$r->id}/voyage")->assertOk();
        $this->assertSame([0, 0, 0, 1], [Quote::count(), TravelRequest::count(), Task::count(), Contact::count()]);
    }

    public function test_money_received_keeps_the_trip_until_the_payment_is_removed(): void
    {
        $this->actAs();
        $f = $this->sold();
        $this->postJson("/api/trip-files/{$f->id}/payments", ['amount_cents' => 50000, 'received_on' => today()->toDateString(), 'method' => 'virement'])->assertSuccessful();
        $this->deleteJson("/api/trip-files/{$f->id}/voyage")->assertStatus(409);
        $this->deleteJson("/api/requests/{$f->travel_request_id}/voyage")->assertStatus(409);
        $this->assertSame([1, 1, 1], [TripFile::count(), Quote::count(), TravelRequest::count()]);

        $this->deleteJson("/api/trip-files/{$f->id}/payments/{$f->payments()->first()->id}")->assertOk();
        $this->deleteJson("/api/trip-files/{$f->id}/voyage")->assertOk();
        $this->assertSame(0, TripFile::count());
    }

    public function test_only_an_administrator_deletes_a_trip(): void
    {
        $f = $this->sold();
        $this->actAs(Role::Apporteur, 'anais@get.fr');
        $this->deleteJson("/api/trip-files/{$f->id}/voyage")->assertForbidden();
        $this->deleteJson("/api/requests/{$f->travel_request_id}/voyage")->assertForbidden();
        $this->assertSame(1, TripFile::count());
    }

    public function test_guided_visits_start_again_for_someone_or_for_oneself(): void
    {
        $seen = ['auto' => false, 'seen' => ['clients' => 1]];
        $other = User::create(['name' => 'Mourad', 'email' => 'mourad@get.fr', 'password' => 'secret-pass-123', 'role' => Role::Direction]);
        $other->forceFill(['tours' => $seen])->save();
        $me = $this->actAs();
        $me->forceFill(['tours' => $seen])->save();

        $this->postJson("/api/team/{$other->id}/tours")->assertOk();
        $this->assertNull($other->fresh()->tours);
        $this->assertSame($seen, $me->fresh()->tours);
        $this->putJson('/api/tours', ['reset' => true])->assertOk()->assertJson(['auto' => true]);
        $this->assertEmpty($me->fresh()->tours['seen'] ?? []);

        $this->actAs(Role::Apporteur, 'anais@get.fr');
        $this->postJson("/api/team/{$other->id}/tours")->assertForbidden();
    }
}
