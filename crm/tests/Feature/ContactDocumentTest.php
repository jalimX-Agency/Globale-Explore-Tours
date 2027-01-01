<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Enums\TripFileStatus;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Document;
use App\Models\TripFile;
use App\Models\User;
use App\Services\EmailTemplates;
use App\Services\Journal;
use App\Services\PersonalData;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Les documents reçus avant que le voyage soit vendu. */
class ContactDocumentTest extends TestCase
{
    use RefreshDatabase;

    private const PDF = "%PDF-1.4\nun passeport\n%%EOF";

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2027-01-01 10:00:00');
        Storage::fake('documents');
    }

    private function actAs(Role $role = Role::Direction, string $email = 'laura@get.fr'): User
    {
        $user = User::firstOrCreate(['email' => $email], ['name' => ucfirst(explode('@', $email)[0]), 'password' => 'secret-pass-123', 'role' => $role])->fresh();
        Sanctum::actingAs($user);

        return $user;
    }

    private function client(array $with = []): Contact
    {
        return Contact::create($with + ['first_name' => 'Claire', 'last_name' => 'Vasseur', 'email' => uniqid().'@example.test']);
    }

    private function trip(Contact $c, array $with = [], array $names = ['Claire', 'Marc']): TripFile
    {
        $f = TripFile::create($with + ['reference' => 'GE-'.uniqid(), 'contact_id' => $c->id, 'apporteur_id' => $c->apporteur_id, 'circuit' => 'Maroc', 'departure_on' => '2027-04-12', 'return_on' => '2027-04-20', 'total_cents' => 100000]);
        foreach ($names as $name) {
            $f->travelers()->create(['first_name' => $name, 'last_name' => 'Vasseur']);
        }

        return $f->fresh();
    }

    private function add(Contact $c, string $type = 'passeport', string $name = 'Passeport de Claire', array $with = [], array $file = [])
    {
        $uid = (string) Str::uuid();
        $this->call('POST', "/api/contacts/{$c->id}/uploads/$uid/0", server: ['CONTENT_TYPE' => 'application/octet-stream', 'HTTP_ACCEPT' => 'application/json'], content: self::PDF)->assertNoContent();

        return $this->postJson("/api/contacts/{$c->id}/documents", $with + ['files' => [$file + ['uid' => $uid, 'size' => strlen(self::PDF), 'name' => $name, 'type' => $type]]]);
    }

    private function change(Contact $c, array $what)
    {
        return $this->postJson("/api/contacts/{$c->id}/documents/change", $what);
    }

    public function test_a_document_waits_on_the_record_and_opening_a_passport_is_noted(): void
    {
        $this->actAs();
        $c = $this->client();
        $r = $this->add($c)->assertOk()->assertJsonPath('documents.0.kept', ['until' => '2027-07-01', 'sold' => false])->assertJsonPath('documents.0.trip_file_id', null);
        $id = $r->json('document_ids.0');
        $this->add($c, 'programme', 'Programme')->assertOk()->assertJsonCount(2, 'documents')->assertJsonPath('documents.0.kept', null);
        $this->add($c, 'facture')->assertUnprocessable(); // un papier interne reste dans le dossier

        $this->assertSame(self::PDF, $this->get("/api/contacts/{$c->id}/documents/$id/file")->assertOk()->streamedContent());
        $this->get("/api/contacts/{$c->id}/documents/$id/file")->assertOk();
        $this->assertSame(1, ActivityLog::query()->where('action', 'document.passport_viewed')->count());
        $this->get('/api/contacts/'.$this->client()->id."/documents/$id/file")->assertNotFound();

        $says = collect((new Journal(ActivityLog::query()->latest('id')->get()))->lines())->map(fn ($l) => implode('', $l['text']));
        $this->assertContains('a ouvert la copie du passeport de Claire, fiche de Claire Vasseur', $says);
        $this->assertContains('a ajouté Passeport de Claire à la fiche de Claire Vasseur', $says);
        $this->assertNotEmpty($this->getJson("/api/contacts/{$c->id}")->assertOk()->assertJsonCount(2, 'documents')->json('history'));
    }

    public function test_an_apporteur_adds_to_their_own_clients_and_removes_only_what_they_added(): void
    {
        $anais = $this->actAs(Role::Apporteur, 'anais@get.fr');
        $a = Apporteur::create(['name' => 'Anaïs', 'user_id' => $anais->id, 'active' => true, 'commission_rate_bp' => 1000]);
        [$mine, $other] = [$this->client(['apporteur_id' => $a->id]), $this->client()];
        $this->actAs();
        $lauras = $this->add($mine, 'contrat', 'Contrat')->json('document_ids.0');
        $theirs = $this->add($other)->json('document_ids.0');

        $this->actAs(Role::Apporteur, 'anais@get.fr');
        $own = $this->add($mine->fresh())->assertOk()->json('document_ids.0');
        $uid = Str::uuid();
        $this->call('POST', "/api/contacts/{$other->id}/uploads/$uid/0", content: self::PDF)->assertForbidden();
        $this->postJson("/api/contacts/{$other->id}/documents", [])->assertForbidden();
        $this->get("/api/contacts/{$other->id}/documents/$theirs/file")->assertForbidden();
        $this->get("/api/contacts/{$mine->id}/documents/$theirs/file")->assertNotFound();
        $this->change($mine, ['delete' => [$lauras]])->assertForbidden();
        $this->change($mine, ['delete' => [$own]])->assertOk()->assertJsonCount(1, 'documents');
        $this->change($mine, ['restore' => [$own]])->assertOk()->assertJsonCount(2, 'documents');

        // Un voyage de ce client confié à quelqu'un d'autre ne se montre pas ici.
        $f = $this->trip($mine, ['apporteur_id' => null]);
        $this->getJson("/api/contacts/{$mine->id}")->assertJsonCount(0, 'document_trips');
        $this->change($mine, ['move' => [['id' => $own, 'trip_file_id' => $f->id, 'traveler_id' => $f->travelers[0]->id]]])->assertUnprocessable();
    }

    public function test_it_moves_into_a_trip_and_back(): void
    {
        $this->actAs();
        $c = $this->client();
        $id = $this->add($c)->json('document_ids.0');
        $f = $this->trip($c);
        [$claire, $marc] = $f->travelers->modelKeys();
        $this->add($this->client(), 'passeport', 'Passeport de Marc'); // un autre client

        $this->getJson("/api/trip-files/{$f->id}")->assertJsonCount(1, 'on_record')->assertJsonPath('on_record.0.traveler_id', $claire);
        $this->assertStringNotContainsString('photo', explode("\n", EmailTemplates::missingFromTravelers($f->fresh()))[0]); // pas redemandé
        $this->putJson("/api/trip-files/{$f->id}/documents/record", ['take' => $id])->assertUnprocessable(); // à qui ?
        $this->putJson("/api/trip-files/{$f->id}/documents/record", ['take' => $id, 'traveler_id' => $claire])->assertOk()
            ->assertJsonCount(0, 'on_record')->assertJsonPath('documents.0.from_record', true)->assertJsonPath('documents.0.traveler_id', $claire);
        $this->assertNull(Document::find($id)->erase_on);
        $this->getJson("/api/contacts/{$c->id}")->assertJsonPath('documents.0.trip_file_id', $f->id);
        $this->get("/api/contacts/{$c->id}/documents/$id/file")->assertNotFound(); // s'ouvre par le dossier
        $this->putJson("/api/trip-files/{$f->id}/documents/record", ['give_back' => $id])->assertOk()->assertJsonCount(1, 'on_record');

        $this->change($c, ['move' => [['id' => $id, 'trip_file_id' => $f->id, 'traveler_id' => $marc]]])->assertOk()->assertJsonPath('documents.0.traveler_id', $marc);
        $this->patchJson("/api/contacts/{$c->id}/documents/$id", ['name' => 'Passeport', 'trip_file_id' => null])->assertOk()->assertJsonPath('documents.0.trip_file_id', null)->assertJsonPath('documents.0.name', 'Passeport');

        $old = $this->trip($c, ['departure_on' => '2026-05-01', 'return_on' => '2026-05-10']);
        $this->change($c, ['move' => [['id' => $id, 'trip_file_id' => $old->id, 'traveler_id' => $old->travelers[0]->id]]])->assertUnprocessable();
        $f->forceFill(['status' => TripFileStatus::Cancelled])->saveQuietly();
        $this->change($c, ['move' => [['id' => $id, 'trip_file_id' => $f->id, 'traveler_id' => $claire]]])->assertUnprocessable();
        $foreign = $this->trip($this->client());
        $this->change($c, ['move' => [['id' => $id, 'trip_file_id' => $foreign->id, 'traveler_id' => $foreign->travelers[0]->id]]])->assertUnprocessable();
    }

    public function test_an_added_document_can_go_straight_into_a_trip(): void
    {
        $this->actAs();
        $c = $this->client();
        $f = $this->trip($c);
        $this->add($c, 'contrat', 'Contrat', ['trip_file_id' => $f->id])->assertOk()->assertJsonPath('documents.0.trip_file_id', $f->id);
        $this->assertSame(1, ActivityLog::query()->where('action', 'document.added')->where('subject_type', $f->getMorphClass())->count());
    }

    public function test_a_passport_without_a_trip_is_erased_after_six_months_unless_something_is_sold(): void
    {
        $this->actAs();
        [$c, $buyer] = [$this->client(), $this->client()];
        $this->add($c);
        $this->add($c, 'contrat', 'Contrat');
        $this->add($buyer);
        $this->trip($buyer, ['departure_on' => '2027-09-01', 'return_on' => '2027-09-10']);
        $this->getJson("/api/contacts/{$buyer->id}")->assertJsonPath('documents.0.kept', ['until' => '2028-03-11', 'sold' => true]);

        $this->travelTo('2027-06-30 08:00:00');
        TripFile::upkeep();
        $this->assertSame(3, Document::query()->count());
        $this->travelTo('2027-07-01 08:00:00');
        TripFile::upkeep();
        $this->assertSame(['contrat', 'passeport'], Document::query()->orderBy('type')->pluck('type')->all());
        $this->assertSame(0, Document::query()->where('contact_id', $c->id)->where('type', 'passeport')->count());
        $this->assertCount(2, Storage::disk('documents')->allFiles());
        $this->assertSame(1, ActivityLog::query()->where('action', 'contact.passports_purged')->where('subject_id', $c->id)->count());
        $this->travelTo('2028-03-11 08:00:00');
        TripFile::upkeep();
        $this->assertSame(0, Document::query()->where('type', 'passeport')->count());
    }

    public function test_it_follows_the_person_when_their_data_is_copied_or_erased(): void
    {
        $this->actAs();
        $c = $this->client();
        $this->add($c);
        $this->add($c, 'passeport', 'Passeport de Marc');
        $this->add($c, 'programme', 'Programme');
        $this->assertSame(['Passeport de Claire.pdf', 'Programme.pdf'], array_column(PersonalData::copy($c)['documents'], 'name')); // celui de Marc est à Marc
        $this->getJson('/api/contacts/deletion?ids='.$c->id)->assertJsonPath('documents', 3);

        $this->postJson('/api/contacts/bulk', ['ids' => [$c->id], 'action' => 'delete'])->assertOk();
        $this->assertSame(0, Document::withTrashed()->count());
        $this->assertCount(0, Storage::disk('documents')->allFiles());

        $sold = $this->client();
        $this->trip($sold, ['departure_on' => '2026-01-01', 'return_on' => '2026-01-08', 'paid_cents' => 100000]);
        $this->add($sold);
        PersonalData::erase($sold, 'demande');
        $this->assertSame(0, Document::withTrashed()->count());
    }
}
