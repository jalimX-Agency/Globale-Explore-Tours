<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\SavedFilter;
use App\Models\Task;
use App\Models\TripFile;
use App\Models\User;
use App\Services\Access;
use App\Services\PersonalData;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Étiquettes, préférences, filtres enregistrés et tâches par personne (6.1, 6.9, 6.10, RG11). */
class FinishingTest extends TestCase
{
    use RefreshDatabase;

    private User $laura;

    private User $mourad;

    private User $ana;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2027-01-10 10:00:00');
        [$this->laura, $this->mourad, $this->ana] = [$this->user('Laura', Role::Direction), $this->user('Mourad', Role::Direction), $this->user('Anais', Role::Apporteur)];
        Apporteur::create(['name' => 'Anais', 'email' => 'anais@example.test', 'user_id' => $this->ana->id, 'commission_rate_bp' => 1000]);
        Sanctum::actingAs($this->laura);
    }

    private function user(string $name, Role $role): User
    {
        return User::create(['name' => $name, 'email' => strtolower($name).'@example.test', 'password' => 'secret-pass-123', 'role' => $role]);
    }

    private function client(string $name, array $with = [], ?string $destination = null, array $request = []): Contact
    {
        $c = Contact::create($with + ['first_name' => $name, 'last_name' => 'Exemple', 'email' => strtolower($name).'@client.test', 'source' => 'email']);
        if ($destination) {
            $c->travelRequests()->create($request + ['destination' => $destination, 'source' => 'email', 'apporteur_id' => $c->apporteur_id]);
        }

        return $c;
    }

    private function names(string $query): array
    {
        return collect($this->getJson("/api/contacts?$query")->assertOk()->json('data'))->pluck('first_name')->sort()->values()->all();
    }

    // ---- Étiquettes -------------------------------------------------------------------------------------------------

    public function test_a_tag_written_differently_is_the_same_tag(): void
    {
        [$a, $b] = [$this->client('Alice', ['tags' => ['Fidèle']]), $this->client('Bruno')];
        $this->putJson("/api/contacts/{$b->id}/tags", ['tags' => [' fidele ', 'FIDELE', 'Lune  de miel', '']])->assertOk()->assertExactJson(['tags' => ['Fidèle', 'Lune de miel']]);
        $this->putJson("/api/contacts/{$b->id}/tags", ['tags' => ['Fidèle', 'Lune de miel']])->assertOk();
        $this->assertSame(1, ActivityLog::where('action', 'contact.tagged')->count()); // rien n'a changé la seconde fois
        $this->getJson('/api/tags')->assertJsonPath('data', [['name' => 'Fidèle', 'count' => 2], ['name' => 'Lune de miel', 'count' => 1]]);
        $this->putJson("/api/contacts/{$b->id}/tags", ['tags' => [str_repeat('x', 31)]])->assertUnprocessable();
        $this->putJson("/api/contacts/{$b->id}/tags", ['tags' => []])->assertOk();
        $this->assertNull($b->fresh()->tags);

        Sanctum::actingAs($this->ana);
        $this->putJson("/api/contacts/{$a->id}/tags", ['tags' => []])->assertForbidden();
        $this->putJson('/api/tags', ['changes' => [['from' => 'Fidèle', 'to' => null]]])->assertForbidden();
        $this->getJson('/api/tags')->assertJsonPath('data', [['name' => 'Fidèle']]);
    }

    public function test_renaming_merges_and_follows_in_saved_filters(): void
    {
        $both = $this->client('Alice', ['tags' => ['Famille', 'Familles']]);
        $one = $this->client('Bruno', ['tags' => ['Familles', 'VIP']]);
        $f = SavedFilter::create(['user_id' => $this->mourad->id, 'name' => 'Familles', 'query' => ['filter' => 'tous', 'tag' => 'Familles']]);
        $this->putJson('/api/tags', ['changes' => [['from' => 'Familles', 'to' => 'famille'], ['from' => 'VIP', 'to' => null], ['from' => 'Inconnue', 'to' => 'X']]])
            ->assertOk()->assertJsonPath('data', [['name' => 'Famille', 'count' => 2]]);
        $this->assertSame([['Famille'], ['Famille'], 'Famille'], [$both->fresh()->tags, $one->fresh()->tags, $f->fresh()->query['tag']]);
        $this->putJson('/api/tags', ['changes' => [['from' => 'Famille', 'to' => 'FAMILLE']]])->assertJsonPath('data.0.name', 'FAMILLE');
        $said = collect($this->getJson('/api/journal')->json('data'))->map(fn ($l) => implode('', $l['text']));
        $this->assertContains('a retiré l\'étiquette VIP de 1 fiche', $said->all());
        $this->assertContains('a renommé une étiquette en FAMILLE', $said->all());
    }

    public function test_tagging_a_selection_adds_and_never_removes(): void
    {
        [$a, $b] = [$this->client('Alice', ['tags' => ['VIP']]), $this->client('Bruno')];
        $this->postJson('/api/contacts/bulk', ['ids' => [$a->id, $b->id], 'action' => 'tag', 'tags' => ['vip', 'Famille']])->assertOk()->assertJsonPath('done', 2);
        $this->assertSame([['VIP', 'Famille'], ['VIP', 'Famille']], [$a->fresh()->tags, $b->fresh()->tags]);
        $this->postJson('/api/contacts/bulk', ['ids' => [$a->id], 'action' => 'tag'])->assertUnprocessable();
        Sanctum::actingAs($this->ana);
        $this->postJson('/api/contacts/bulk', ['ids' => [$a->id], 'action' => 'tag', 'tags' => ['Pris']])->assertJsonPath('done', 0);
    }

    // ---- Préférences ------------------------------------------------------------------------------------------------

    public function test_preferences_and_needs_follow_the_open_trips(): void
    {
        $c = $this->client('Alice');
        $trip = function (string $status, ?string $needs) use ($c) {
            $f = TripFile::create(['reference' => 'GE-'.uniqid(), 'contact_id' => $c->id, 'circuit' => 'Japon', 'departure_on' => '2027-03-01', 'return_on' => '2027-03-09', 'total_cents' => 1000]);
            $f->openSeats(2);
            $f->travelers()->where('is_main', true)->update(['special_needs' => $needs]);
            $f->forceFill(['status' => $status])->save();

            return fn () => $f->travelers()->where('is_main', true)->value('special_needs');
        };
        [$open, $written, $over] = [$trip('en_attente', null), $trip('en_attente', 'Lit bébé'), $trip('annule', null)];

        $this->putJson("/api/contacts/{$c->id}/preferences", ['types' => ['Plage'], 'destinations' => 'Japon, Islande', 'seasons' => ['Été'], 'budget_cents' => 200000, 'travelers_count' => 3, 'needs' => 'Sans noix'])->assertOk();
        $this->assertSame(['Sans noix', 'Lit bébé', null], [$open(), $written(), $over()]);
        $this->getJson("/api/contacts/{$c->id}")->assertJsonPath('preferences.destinations', 'Japon, Islande')->assertJsonPath('preferences.budget_cents', 200000);
        $this->assertStringNotContainsString('noix', ActivityLog::all()->toJson()); // un besoin peut parler de santé

        $new = TripFile::create(['reference' => 'GE-neuf', 'contact_id' => $c->id, 'circuit' => 'Japon', 'departure_on' => '2027-05-01', 'return_on' => '2027-05-09', 'total_cents' => 1000]);
        $new->openSeats(2);
        $this->assertSame(['Sans noix', null], $new->travelers()->orderBy('id')->pluck('special_needs')->all());

        $this->putJson("/api/contacts/{$c->id}/preferences", ['types' => ['Ski']])->assertUnprocessable();
        $this->putJson("/api/contacts/{$c->id}/preferences", ['types' => [], 'needs' => ''])->assertOk()->assertExactJson(['preferences' => null]);
        $this->assertSame([null, 'Lit bébé'], [$open(), $written()]);
        Sanctum::actingAs($this->ana);
        $this->putJson("/api/contacts/{$c->id}/preferences", [])->assertForbidden();
    }

    public function test_the_copy_reads_them_and_the_erasure_empties_them(): void
    {
        $c = $this->client('Alice', ['tags' => ['VIP'], 'preferences' => null]);
        $this->putJson("/api/contacts/{$c->id}/preferences", ['destinations' => 'Japon', 'needs' => 'Sans noix']);
        $this->postJson('/api/tasks', ['title' => 'Appeler sa soeur', 'contact_id' => $c->id])->assertCreated();
        $copy = json_encode(PersonalData::copy($c->fresh()), JSON_UNESCAPED_UNICODE);
        foreach (['Japon', 'Sans noix', 'Appeler sa soeur', 'VIP'] as $said) {
            $this->assertStringContainsString($said, $copy);
        }
        $f = TripFile::create(['reference' => 'GE-vieux', 'contact_id' => $c->id, 'circuit' => 'Japon', 'departure_on' => '2026-03-01', 'return_on' => '2026-03-09', 'total_cents' => 1000]);
        $f->payments()->create(['amount_cents' => 1000, 'received_on' => '2026-02-01', 'method' => 'virement']);
        $f->sync();
        PersonalData::erase($c->fresh(), 'demande');
        $after = Contact::findOrFail($c->id);
        $this->assertSame([null, null, 0], [$after->preferences, $after->tags, Task::count()]);
    }

    // ---- Filtres ----------------------------------------------------------------------------------------------------

    public function test_filters_narrow_the_list_and_its_counts(): void
    {
        $this->client('Alice', ['country' => 'France', 'tags' => ['VIP']], 'Maroc, désert et Marrakech');
        $this->client('Bruno', ['country' => 'france', 'source' => 'site'], 'Japon', ['next_follow_up_at' => '2027-01-20']);
        $this->client('Chloe', ['country' => 'Spain', 'preferences' => null])->forceFill(['preferences' => ['destinations' => 'Islande, Maroc']])->save();
        TripFile::create(['reference' => 'GE-1', 'contact_id' => $this->client('David')->id, 'circuit' => 'Marrakech en famille', 'total_cents' => 1000]);

        $this->assertSame(['Alice', 'Chloe', 'David'], $this->names('destination=Maroc'));
        $this->assertSame(['Alice'], $this->names('destination=Maroc&filter=prospects'));
        $this->assertSame(['Alice'], $this->names('destination=Maroc&filter=sans_relance'));
        $this->assertSame(['Alice'], $this->names('tag=VIP'));
        $this->assertSame(['Alice', 'Bruno'], $this->names('country=France'));
        $this->assertSame(['Bruno'], $this->names('country=France&source=site'));
        $this->assertSame([], $this->names('destination=Inconnue'));
        $this->assertSame([], $this->names('tag=%25'));
        $this->getJson('/api/contacts?destination=Maroc')->assertJsonPath('meta.counts.all', 3)->assertJsonPath('meta.counts.prospects', 1)->assertJsonPath('meta.filters.destination', 'Maroc');
        $this->getJson('/api/contacts/filters')->assertOk()->assertExactJson([
            'destinations' => ['Islande', 'Japon', 'Maroc'], 'tags' => ['VIP'], 'countries' => ['Espagne', 'France'],
            'sources' => [['value' => 'site', 'label' => 'Site web'], ['value' => 'email', 'label' => 'Email']],
        ]);

        Sanctum::actingAs($this->ana); // elle n'a aucun client : rien ne lui dit ce que les autres ont
        $this->getJson('/api/contacts/filters')->assertExactJson(['destinations' => [], 'tags' => [], 'countries' => [], 'sources' => []]);
    }

    public function test_a_saved_filter_belongs_to_one_person(): void
    {
        $this->client('Alice', [], 'Maroc');
        $query = ['filter' => 'sans_relance', 'destination' => 'Maroc', 'autre' => 'x'];
        $id = $this->postJson('/api/saved-filters', ['name' => ' Maroc sans relance ', 'query' => $query])->assertCreated()->assertJsonPath('query', ['filter' => 'sans_relance', 'destination' => 'Maroc'])->json('id');
        $this->postJson('/api/saved-filters', ['name' => 'MAROC sans relance', 'query' => $query])->assertUnprocessable()->assertJsonPath('errors.name.0', 'Vous avez déjà un filtre à ce nom.');
        $this->postJson('/api/saved-filters', ['name' => '  ', 'query' => $query])->assertJsonPath('errors.name.0', 'Donnez un nom à ce filtre.');
        $this->getJson('/api/contacts')->assertJsonPath('meta.saved', [['id' => $id, 'name' => 'Maroc sans relance', 'query' => ['filter' => 'sans_relance', 'destination' => 'Maroc'], 'count' => 1]]);
        $this->putJson("/api/saved-filters/$id", ['name' => 'Maroc'])->assertOk()->assertJsonPath('query.destination', 'Maroc');

        Sanctum::actingAs($this->mourad);
        $this->getJson('/api/contacts')->assertJsonPath('meta.saved', []);
        $this->putJson("/api/saved-filters/$id", ['name' => 'Volé'])->assertNotFound();
        $this->deleteJson("/api/saved-filters/$id")->assertNotFound();
        $this->postJson('/api/saved-filters', ['name' => 'Maroc', 'query' => $query])->assertCreated();
        Sanctum::actingAs($this->laura);
        $this->deleteJson("/api/saved-filters/$id")->assertNoContent();
        $this->assertSame(1, SavedFilter::count());
    }

    // ---- Tâches -----------------------------------------------------------------------------------------------------

    public function test_a_task_given_to_someone_rings_their_bell(): void
    {
        $c = $this->client('Alice');
        $t = $this->postJson('/api/tasks', ['title' => 'Envoyer les horaires', 'due_at' => '2027-01-15', 'owner_id' => $this->mourad->id, 'contact_id' => $c->id])
            ->assertCreated()->assertJsonPath('by', 'Laura')->assertJsonPath('contact.name', 'Alice Exemple')->json('id');
        $this->getJson('/api/notifications')->assertJsonPath('data', []);
        $this->getJson("/api/contacts/{$c->id}")->assertJsonPath('tasks.0.owner', 'Mourad');

        Sanctum::actingAs($this->mourad);
        $this->getJson('/api/notifications')->assertJsonPath('data.0.title', 'Envoyer les horaires')->assertJsonPath('data.0.detail', 'Alice Exemple, demandé par Laura, pour le 15/01/2027')->assertJsonCount(1, 'data');
        $this->travelTo('2027-01-15 09:00:00');
        $this->getJson('/api/notifications')->assertJsonPath('data.0.detail', 'Alice Exemple, demandé par Laura')->assertJsonCount(1, 'data');
        $this->postJson("/api/tasks/$t/complete")->assertOk();
        $this->getJson('/api/notifications')->assertJsonPath('data', []);
        // Changer la date ne la redonne pas ; changer de personne, si.
        $this->putJson("/api/tasks/$t", ['title' => 'Horaires', 'due_at' => '2027-01-16', 'owner_id' => $this->mourad->id])->assertOk()->assertJsonPath('by', 'Laura')->assertJsonPath('contact', null);
        $this->putJson("/api/tasks/$t", ['title' => 'Horaires', 'owner_id' => $this->laura->id])->assertJsonPath('by', 'Mourad');
    }

    public function test_an_apporteur_only_has_their_own_tasks(): void
    {
        $hers = $this->client('Bea', ['apporteur_id' => $this->ana->apporteur->id]);
        $other = $this->client('Alice');
        $this->postJson('/api/tasks', ['title' => 'X', 'owner_id' => $this->ana->id, 'contact_id' => $other->id])->assertUnprocessable()->assertJsonPath('errors.contact_id.0', 'Anais ne voit pas cette fiche. Confiez-lui d\'abord ce client, ou laissez vide.');
        $asked = $this->postJson('/api/tasks', ['title' => 'Demander les passeports', 'owner_id' => $this->ana->id, 'contact_id' => $hers->id])->assertCreated()->json('id');
        $mine = $this->postJson('/api/tasks', ['title' => 'À moi', 'contact_id' => $hers->id])->json('id');

        Sanctum::actingAs($this->ana);
        $this->assertSame([$asked], collect($this->getJson('/api/tasks?owner_id=all')->json())->pluck('id')->all());
        $this->getJson("/api/contacts/{$hers->id}")->assertJsonCount(1, 'tasks')->assertJsonMissingPath('team');
        $this->getJson('/api/dashboard?owner=all')->assertJsonMissingPath('team')->assertJsonMissingPath('others_late');
        $this->putJson("/api/tasks/$mine", ['title' => 'Prise'])->assertForbidden();
        $this->deleteJson("/api/tasks/$mine")->assertForbidden();
        $this->deleteJson("/api/tasks/$asked")->assertForbidden(); // demandée par quelqu'un : elle se fait, elle ne disparaît pas
        $this->postJson('/api/tasks', ['title' => 'Y', 'contact_id' => $other->id])->assertUnprocessable();
        // Elle ne donne une tâche à personne, même en le demandant.
        $own = $this->postJson('/api/tasks', ['title' => 'Z', 'owner_id' => $this->laura->id])->assertCreated()->assertJsonPath('owner', 'Anais')->json('id');
        $this->deleteJson("/api/tasks/$own")->assertNoContent();

        $hers->update(['apporteur_id' => null]); // reprise par l'agence : le nom ne se lit plus
        $this->getJson('/api/tasks')->assertJsonPath('0.contact', null)->assertJsonPath('0.target', null);
        $this->assertStringNotContainsString('Bea', json_encode($this->getJson('/api/notifications')->json()));
    }

    public function test_a_deleted_task_can_come_back_until_the_next_day(): void
    {
        $t = $this->postJson('/api/tasks', ['title' => 'Oups'])->json('id');
        $this->deleteJson("/api/tasks/$t")->assertNoContent();
        $this->getJson('/api/tasks')->assertExactJson([]);
        $this->getJson('/api/tasks?status=supprimee')->assertExactJson([]);
        $this->postJson("/api/tasks/$t/reopen")->assertOk();
        $this->getJson('/api/tasks')->assertJsonCount(1);
        $this->deleteJson("/api/tasks/$t");
        $this->travel(2)->days();
        Task::tidy();
        $this->assertSame(0, Task::count());
        $r = Task::create(['title' => 'Rappel', 'owner_id' => $this->laura->id, 'origin' => 'automatique']);
        $this->putJson("/api/tasks/{$r->id}", ['title' => 'Autre'])->assertUnprocessable();
    }

    public function test_the_home_page_opens_on_my_own_work(): void
    {
        $due = ['next_follow_up_at' => '2027-01-10 09:00'];
        $this->client('Libre', [], 'Maroc', $due);
        $this->client('Amoi', [], 'Maroc', $due + ['owner_id' => $this->laura->id]);
        $this->client('Alui', [], 'Maroc', $due + ['owner_id' => $this->mourad->id]);
        $this->client('Aelle', ['apporteur_id' => $this->ana->apporteur->id], 'Maroc', $due + ['owner_id' => $this->ana->id]);
        Task::create(['title' => 'En retard', 'owner_id' => $this->mourad->id, 'due_at' => '2027-01-08']);
        Task::create(['title' => 'Aujourd\'hui', 'owner_id' => $this->ana->id, 'due_at' => '2027-01-10']);
        $who = fn (string $q = '') => collect($this->getJson("/api/dashboard$q")->assertOk()->json('upcoming_follow_ups'))->map(fn ($r) => explode(' ', $r['contact_name'])[0])->sort()->values()->all();

        $this->assertSame(['Amoi', 'Libre'], $who());
        $this->assertSame(['Alui'], $who('?owner='.$this->mourad->id));
        $this->assertSame(['Aelle'], $who('?owner='.$this->ana->id));
        $this->assertCount(4, $who('?owner=all'));
        $this->getJson('/api/dashboard')->assertJsonPath('others_late', 1)->assertJsonCount(3, 'team')->assertJsonPath('follow_ups_due', 4);
        $this->getJson('/api/tasks?owner_id=all')->assertJsonCount(2);
        $this->getJson('/api/tasks?owner_id='.$this->ana->id)->assertJsonCount(1);
        Sanctum::actingAs($this->ana);
        $this->assertSame(['Aelle'], $who('?owner=all'));
    }

    public function test_tasks_follow_when_someone_leaves(): void
    {
        $this->postJson('/api/tasks', ['title' => 'À reprendre', 'owner_id' => $this->mourad->id]);
        Access::handOver($this->mourad, $this->laura);
        $this->getJson('/api/tasks')->assertJsonPath('0.title', 'À reprendre')->assertJsonPath('0.by', null);
    }
}
