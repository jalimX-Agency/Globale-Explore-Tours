<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Partner;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PartnerTest extends TestCase
{
    use RefreshDatabase;

    private User $laura;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-30 10:00:00');
        $this->laura = User::create(['name' => 'Laura', 'email' => 'laura@get.fr', 'password' => 'secret-pass-123', 'role' => Role::Direction])->fresh();
        Sanctum::actingAs($this->laura);
    }

    private function agency(string $name = 'Atlas Horizons', array $extra = []): Partner
    {
        return Partner::create($extra + ['name' => $name, 'country' => 'Maroc', 'runs_trips' => true]);
    }

    private function trip(string $status = 'en_attente', ?Apporteur $a = null): TripFile
    {
        $c = Contact::create(['first_name' => 'T', 'last_name' => 'Girard', 'email' => uniqid().'@example.test', 'apporteur_id' => $a?->id]);
        $f = TripFile::create(['reference' => 'GE-20261201-'.random_int(1000, 9999), 'contact_id' => $c->id, 'apporteur_id' => $a?->id, 'circuit' => 'Maroc', 'departure_on' => '2027-06-01', 'return_on' => '2027-06-10', 'total_cents' => 300000, 'status' => $status]);
        $f->openSeats(1);

        return $f->fresh();
    }

    public function test_an_agency_is_added_with_its_first_contact(): void
    {
        $this->postJson('/api/partners', ['name' => 'Atlas'])->assertStatus(422)->assertJsonValidationErrors('roles');
        $data = ['name' => ' Atlas Horizons ', 'country' => 'Maroc', 'roles' => ['organise'], 'conditions' => "Net\n30 jours", 'contact' => ['name' => 'Salma', 'phone' => '+212 600 000 001', 'email' => null]];
        $id = $this->postJson('/api/partners', $data)->assertCreated()->assertJsonPath('name', 'Atlas Horizons')
            ->assertJsonPath('roles', ['organise'])->assertJsonPath('contacts.0.name', 'Salma')->json('id');
        // Sans nom, le numéro porte celui de l'agence ; sans rien, pas de contact vide.
        $this->postJson('/api/partners', ['name' => 'Nippon', 'roles' => ['envoie'], 'contact' => ['phone' => '+81 1']])->assertCreated()->assertJsonPath('contacts.0.name', 'Nippon');
        $this->postJson('/api/partners', ['name' => 'Vide', 'roles' => ['envoie'], 'contact' => ['name' => null, 'phone' => null, 'email' => null]])->assertCreated()->assertJsonPath('contacts', []);

        $this->postJson('/api/partners', ['name' => 'ATLAS  horizons', 'roles' => ['envoie']])->assertStatus(409)->assertJsonPath('duplicate_id', $id);
        $this->putJson("/api/partners/$id", ['name' => 'Atlas Horizons', 'roles' => ['envoie', 'organise'], 'notes' => 'Rapides'])->assertOk()
            ->assertJsonPath('roles', ['organise', 'envoie'])->assertJsonPath('notes', 'Rapides')->assertJsonPath('conditions', "Net\n30 jours");
        $this->assertSame(['Atlas Horizons', 'Nippon', 'Vide'], $this->getJson('/api/partners')->assertOk()->json('data.*.name'));
    }

    public function test_contacts_can_be_reached(): void
    {
        $p = $this->agency();
        $url = "/api/partners/{$p->id}/contacts";
        $this->postJson($url, ['name' => 'Salma'])->assertStatus(422)->assertJsonPath('errors.phone.0', 'Ajoutez un téléphone ou un email.');
        $this->postJson($url, ['name' => 'Salma', 'email' => 's@example.test', 'urgent' => true])->assertStatus(422)->assertJsonPath('errors.phone.0', 'Un numéro d\'urgence doit avoir un téléphone.');
        $id = $this->postJson($url, ['name' => 'Salma', 'email' => 's@example.test', 'urgent' => false])->assertCreated()->json('contacts.0.id');
        $this->putJson("$url/$id", ['name' => 'Salma', 'phone' => '+212 1', 'urgent' => true])->assertOk()->assertJsonPath('contacts.0.urgent', true);
        $other = $this->agency('Autre');
        $this->putJson("/api/partners/{$other->id}/contacts/$id", ['name' => 'X', 'phone' => '1'])->assertNotFound();
        $this->deleteJson("/api/partners/{$other->id}/contacts/$id")->assertNotFound();
        $this->deleteJson("$url/$id")->assertOk()->assertJsonPath('contacts', []);
    }

    public function test_linking_a_trip(): void
    {
        [$p, $f] = [$this->agency(), $this->trip()];
        $p->contacts()->create(['name' => 'Permanence', 'phone' => '+212 2', 'urgent' => true]);
        $url = "/api/trip-files/{$f->id}/partners";

        $this->assertSame([$f->id], $this->getJson("/api/partners/{$p->id}/linkable")->json('data.*.id'));
        $this->putJson("$url/{$p->id}", ['role' => 'autre'])->assertStatus(422);
        $this->putJson("$url/{$p->id}", ['role' => 'organise', 'reference' => 'AH-1'])->assertOk()
            ->assertJsonPath('partners.0.reference', 'AH-1')->assertJsonPath('partners.0.urgent.0.phone', '+212 2')
            ->assertJsonPath('history.0.label', 'Atlas Horizons organise le voyage');
        $this->assertSame([], $this->getJson("/api/partners/{$p->id}/linkable")->json('data'));

        // Corriger le lien ne le double pas ; le nouveau rôle se retrouve sur la fiche.
        $this->putJson("$url/{$p->id}", ['role' => 'envoie'])->assertOk()->assertJsonCount(1, 'partners')->assertJsonPath('partners.0.reference', null)->assertJsonPath('partners.0.urgent', []);
        $this->getJson("/api/partners/{$p->id}")->assertJsonPath('roles', ['organise', 'envoie'])->assertJsonPath('running_trips.0.role', 'envoie');

        $this->postJson($url, ['name' => 'atlas horizons', 'role' => 'organise'])->assertStatus(409);
        $this->postJson($url, ['name' => 'Iceland Nord', 'role' => 'organise'])->assertOk()->assertJsonCount(2, 'partners');
        $this->assertTrue(Partner::firstWhere('name', 'Iceland Nord')->runs_trips);

        $this->deleteJson("$url/{$p->id}")->assertOk()->assertJsonCount(1, 'partners')->assertJsonPath('history.0.label', 'Agence retirée : Atlas Horizons');
        $n = ActivityLog::count();
        $this->deleteJson("$url/{$p->id}")->assertOk();
        $this->assertSame($n, ActivityLog::count());
    }

    public function test_a_linked_agency_is_archived_never_deleted(): void
    {
        [$p, $free, $f] = [$this->agency(), $this->agency('Libre'), $this->trip()];
        $f->partners()->attach($p->id, ['role' => 'organise']);
        $bulk = fn (string $action, array $of) => $this->postJson('/api/partners/bulk', ['ids' => array_map(fn ($x) => $x->id, $of), 'action' => $action]);

        $bulk('delete', [$p, $free])->assertExactJson(['done' => 1, 'kept' => ['Atlas Horizons']]);
        $bulk('archive', [$p])->assertExactJson(['done' => 1, 'kept' => []]);
        $bulk('archive', [$p])->assertExactJson(['done' => 0, 'kept' => []]);
        // Le voyage la garde et son lien se corrige encore ; un nouveau voyage ne la prend plus.
        $this->putJson("/api/trip-files/{$f->id}/partners/{$p->id}", ['role' => 'organise', 'reference' => 'X'])->assertOk()->assertJsonPath('partners.0.reference', 'X');
        $this->putJson("/api/trip-files/{$this->trip()->id}/partners/{$p->id}", ['role' => 'organise'])->assertStatus(422);
        $bulk('restore', [$p])->assertExactJson(['done' => 1, 'kept' => []]);

        // Un dossier supprimé emporte son lien, pas l'agence.
        $f->delete();
        $this->assertSame(0, $p->tripFiles()->count());
        $this->assertNotNull($p->fresh());
    }

    public function test_a_cancelled_trip_keeps_its_agency_and_moves_to_the_past(): void
    {
        [$p, $f] = [$this->agency(), $this->trip()];
        $this->putJson("/api/trip-files/{$f->id}/partners/{$p->id}", ['role' => 'organise'])->assertOk();
        $f->update(['status' => 'annule', 'cancelled_by' => 'client', 'cancel_reason' => 'Santé', 'cancelled_on' => '2026-12-30']);
        $this->getJson("/api/partners/{$p->id}")->assertJsonPath('running_trips', [])->assertJsonPath('past_trips.0.status', 'annule');
        $this->getJson('/api/partners')->assertJsonPath('data.0.trips', 1)->assertJsonPath('data.0.running', 0);
        $this->putJson("/api/trip-files/{$f->id}/partners/{$p->id}", ['role' => 'organise', 'reference' => 'R'])->assertOk()->assertJsonPath('status', 'annule');
    }

    public function test_an_apporteur_sees_only_who_runs_the_trip(): void
    {
        $user = User::create(['name' => 'Anaïs', 'email' => 'a@get.fr', 'password' => 'secret-pass-123', 'role' => Role::Apporteur]);
        $f = $this->trip('en_attente', Apporteur::create(['name' => 'Anaïs', 'user_id' => $user->id]));
        [$run, $send] = [$this->agency(), $this->agency('Voyages Delcourt', ['conditions' => '8 %'])];
        $run->contacts()->create(['name' => 'Permanence', 'phone' => '+212 2', 'urgent' => true]);
        $url = "/api/trip-files/{$f->id}/partners";
        $this->putJson("$url/{$run->id}", ['role' => 'organise'])->assertOk();
        $this->putJson("$url/{$send->id}", ['role' => 'envoie'])->assertOk();
        // Retirée puis remise, elle ne se lit toujours pas dans l'historique.
        $this->deleteJson("$url/{$send->id}")->assertOk();
        $this->putJson("$url/{$send->id}", ['role' => 'envoie'])->assertOk()->assertJsonCount(2, 'partners');

        Sanctum::actingAs($user->fresh());
        $r = $this->getJson("/api/trip-files/{$f->id}")->assertOk()->assertJsonCount(1, 'partners')->assertJsonPath('partners.0.urgent.0.phone', '+212 2');
        $this->assertStringNotContainsString('Delcourt', $r->getContent());
        $this->assertStringNotContainsString('Delcourt', $this->getJson("/api/contacts/{$f->contact_id}")->assertOk()->getContent());
        foreach ([['GET', '/api/partners'], ['GET', "/api/partners/{$run->id}"], ['POST', '/api/partners'], ['PUT', "/api/partners/{$run->id}"], ['POST', '/api/partners/bulk'], ['GET', "/api/partners/{$run->id}/linkable"],
            ['POST', "/api/partners/{$run->id}/contacts"], ['POST', $url], ['PUT', "$url/{$run->id}"], ['DELETE', "$url/{$run->id}"]] as [$m, $u]) {
            $this->json($m, $u)->assertForbidden();
        }
    }
}
