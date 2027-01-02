<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TourTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_new_person_has_seen_nothing_and_visits_open_alone(): void
    {
        $user = User::factory()->create(['name' => 'Anaïs']);
        Sanctum::actingAs($user);

        $res = $this->getJson('/api/tours')->assertOk()->assertJson(['name' => 'Anaïs', 'auto' => true]);
        $this->assertStringContainsString('"seen":{}', $res->getContent()); // un objet, jamais une liste
    }

    public function test_what_is_seen_is_kept_for_this_person_only(): void
    {
        [$one, $two] = User::factory()->count(2)->create();
        Sanctum::actingAs($one);
        $this->putJson('/api/tours', ['page' => 'apercu', 'version' => 2])->assertOk();
        $this->putJson('/api/tours', ['page' => 'devis', 'version' => 1])->assertOk()->assertJsonPath('seen', ['devis' => 1, 'apercu' => 2]);
        // Un vieil onglet ne fait pas revenir en arrière.
        $this->putJson('/api/tours', ['page' => 'apercu', 'version' => 1])->assertOk()->assertJsonPath('seen.apercu', 2);

        Sanctum::actingAs($two);
        $this->assertSame([], $this->getJson('/api/tours')->json('seen'));
    }

    public function test_visits_can_be_stopped_and_started_again_without_losing_what_is_seen(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);
        $this->putJson('/api/tours', ['page' => 'apercu', 'version' => 1])->assertOk();
        $this->putJson('/api/tours', ['auto' => false])->assertOk()->assertJson(['auto' => false, 'seen' => ['apercu' => 1]]);
        Sanctum::actingAs($user->fresh()); // la visite suivante relit le compte
        $this->getJson('/api/tours')->assertJson(['auto' => false]);
        $this->putJson('/api/tours', ['auto' => true])->assertOk()->assertJson(['auto' => true]);
    }

    public function test_anything_else_is_refused(): void
    {
        $this->getJson('/api/tours')->assertUnauthorized();

        $user = User::factory()->create();
        Sanctum::actingAs($user);
        foreach ([[], ['page' => 'apercu'], ['page' => '../x', 'version' => 1], ['page' => str_repeat('a', 41), 'version' => 1], ['page' => 'apercu', 'version' => 0], ['auto' => 'peut-être']] as $bad) {
            $this->putJson('/api/tours', $bad)->assertUnprocessable();
        }
        $user->forceFill(['tours' => ['seen' => array_fill_keys(array_map(fn ($i) => "page{$i}", range(1, 100)), 1)]])->save();
        $this->putJson('/api/tours', ['page' => 'une-de-trop', 'version' => 1])->assertUnprocessable();
    }
}
