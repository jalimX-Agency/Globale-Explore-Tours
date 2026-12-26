<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Document;
use App\Models\Exchange;
use App\Models\TripFile;
use App\Models\User;
use App\Services\DocumentStore;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DocumentsTest extends TestCase
{
    use RefreshDatabase;

    private const PDF = "%PDF-1.4\nun billet pour Nairobi\n%%EOF";

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-26 10:00:00');
        Storage::fake('documents');
    }

    private function actAs(Role $role = Role::Direction, string $email = 'laura@get.fr'): User
    {
        $user = User::firstOrCreate(['email' => $email], ['name' => ucfirst(explode('@', $email)[0]), 'password' => 'secret-pass-123', 'role' => $role])->fresh();
        Sanctum::actingAs($user);

        return $user;
    }

    /** Un voyage de 2 personnes complètes, tout payé, départ dans 12 jours. */
    private function trip(array $with = []): TripFile
    {
        $c = Contact::create(['first_name' => 'Thomas', 'last_name' => 'Girard', 'email' => uniqid().'@example.test', 'apporteur_id' => $with['apporteur_id'] ?? null]);
        $f = TripFile::create($with + ['reference' => 'GE-'.uniqid(), 'contact_id' => $c->id, 'circuit' => 'Kenya', 'departure_on' => '2027-01-07', 'return_on' => '2027-01-17', 'total_cents' => 300000]);
        foreach (['Thomas', 'Emma'] as $name) {
            $f->travelers()->create(['first_name' => $name, 'last_name' => 'Girard', 'birth_date' => '1985-05-05']);
        }
        $f->payments()->create(['amount_cents' => 300000, 'received_on' => '2026-12-01', 'method' => 'virement']);
        $f->sync();

        return $f->fresh();
    }

    private function part(TripFile $f, string $uid, int $part, string $bytes)
    {
        return $this->call('POST', "/api/trip-files/{$f->id}/uploads/$uid/$part", server: ['CONTENT_TYPE' => 'application/octet-stream', 'HTTP_ACCEPT' => 'application/json'], content: $bytes);
    }

    private function add(TripFile $f, string $type, ?int $traveler = null, string $bytes = self::PDF, array $with = [])
    {
        $uid = (string) Str::uuid();
        $this->part($f, $uid, 0, $bytes)->assertNoContent();

        return $this->postJson("/api/trip-files/{$f->id}/documents", $with + ['files' => [['uid' => $uid, 'size' => strlen($bytes), 'name' => ucfirst($type), 'type' => $type, 'traveler_id' => $traveler]]]);
    }

    private function stored(): int
    {
        return count(Storage::disk('documents')->allFiles());
    }

    public function test_a_file_arrives_in_parts_is_kept_encrypted_and_comes_back_whole(): void
    {
        $this->actAs();
        $f = $this->trip();
        $uid = (string) Str::uuid();
        $first = self::PDF.str_repeat('a', 2000);

        $this->part($f, $uid, 1, 'fin')->assertStatus(409); // il manque le début
        $this->part($f, $uid, 0, $first)->assertNoContent();
        $this->part($f, $uid, 0, $first)->assertNoContent(); // renvoyé après une coupure
        $files = fn (int $size) => ['files' => [['uid' => $uid, 'size' => $size, 'name' => 'Billets', 'type' => 'billet']]];
        $this->postJson("/api/trip-files/{$f->id}/documents", $files(strlen($first) + 3))->assertUnprocessable(); // la fin n'est pas arrivée
        $this->part($f, $uid, 1, 'fin')->assertNoContent();
        $r = $this->postJson("/api/trip-files/{$f->id}/documents", $files(strlen($first) + 3))->assertOk()->assertJsonPath('documents.0.added_by', 'Laura');
        $this->postJson("/api/trip-files/{$f->id}/documents", $files(strlen($first) + 3))->assertOk()->assertJsonCount(1, 'documents'); // deux clics

        $id = $r->json('document_ids.0');
        $back = $this->get("/api/trip-files/{$f->id}/documents/$id/file")->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->assertSame($first.'fin', $back->streamedContent());
        foreach (Storage::disk('documents')->allFiles() as $file) {
            $this->assertStringNotContainsString('Nairobi', Storage::disk('documents')->get($file));
        }
    }

    public function test_only_pdf_and_photos_of_15_mo_at_most(): void
    {
        $this->actAs();
        $f = $this->trip();
        $this->part($f, (string) Str::uuid(), 0, "PK\x03\x04zip")->assertUnprocessable()->assertJson(['message' => 'Format refusé. Ajoutez un PDF ou une photo.']);
        $this->part($f, (string) Str::uuid(), 0, '<html><script>alert(1)</script></html>')->assertUnprocessable();
        $this->part($f, (string) Str::uuid(), 0, str_repeat('a', DocumentStore::PART_BYTES + 1))->assertUnprocessable();
        $uid = (string) Str::uuid();
        $this->part($f, $uid, 0, self::PDF)->assertNoContent();
        Document::query()->where('uid', $uid)->update(['size' => Document::MAX_BYTES]);
        $this->part($f, $uid, 1, 'x')->assertUnprocessable()->assertJson(['message' => 'Trop lourd : 15 Mo au plus.']);
        $this->postJson("/api/trip-files/{$f->id}/documents", ['files' => [['uid' => $uid, 'size' => 1, 'name' => 'X', 'type' => 'passeport']]])->assertUnprocessable()->assertJson(['message' => 'Dites à qui est chaque passeport.']);
    }

    public function test_the_next_step_follows_the_documents(): void
    {
        $this->actAs();
        $f = $this->trip();
        $this->getJson("/api/trip-files/{$f->id}")->assertJsonPath('todo.code', 'documents_missing');
        $this->add($f, 'contrat')->assertJsonPath('todo.code', 'documents_missing'); // interne : rien à envoyer
        $a = $this->add($f, 'billet')->assertJson(['todo' => ['code' => 'documents', 'count' => 1, 'some_sent' => false]])->json('document_ids.0');
        $pass = $this->add($f, 'passeport', $f->travelers[0]->id)->json('document_ids.0');

        // L'email propose les billets ; un passeport glissé dans la liste n'est jamais noté comme envoyé.
        // Un passeport trop court ne cache pas l'envoi : il revient quand les documents sont partis.
        $f->travelers()->first()->update(['passport_expires_on' => $f->return_on->copy()->addMonth()]);
        $this->getJson("/api/trip-files/{$f->id}")->assertJson(['todo' => ['code' => 'documents', 'expiring' => 1]]);
        $f->travelers()->first()->update(['passport_expires_on' => null]);

        $this->getJson("/api/contacts/{$f->contact_id}/compose?trip_file_id={$f->id}")->assertJson(['best' => 'documents'])->assertJsonCount(1, 'documents')->assertJsonPath('documents.0.id', $a);
        $this->postJson("/api/contacts/{$f->contact_id}/messages", ['uid' => 'u1', 'channel' => 'email', 'template' => 'documents', 'subject' => 'Vos documents', 'message' => 'Bonjour', 'trip_file_id' => $f->id, 'document_ids' => [$a, $pass]])->assertNoContent();
        $this->assertStringEndsWith('Pièces jointes : Billet', Exchange::query()->latest('id')->first()->body);
        $this->assertNull(Document::find($pass)->sent_at);
        $this->getJson("/api/trip-files/{$f->id}")->assertJsonPath('todo.code', 'ready');

        // Un fichier remplacé : le client a encore l'ancien, et « Défaire » remet tout.
        $new = $this->add($f, 'billet', with: ['replaces' => $a])->assertJson(['todo' => ['code' => 'documents']])->json('document_ids.0');
        $this->assertTrue(Document::find($new)->client_has_old);
        $this->postJson("/api/trip-files/{$f->id}/documents/change", ['delete' => [$new], 'restore' => [$a]])->assertOk()->assertJsonPath('todo.code', 'ready');
    }

    public function test_a_trip_far_away_or_unpaid_does_not_ask_for_documents(): void
    {
        $this->actAs();
        $f = $this->trip(['departure_on' => '2027-03-07', 'return_on' => '2027-03-17']);
        $this->getJson("/api/trip-files/{$f->id}")->assertJsonPath('todo.code', 'ready');
    }

    public function test_opening_a_passport_copy_leaves_one_trace(): void
    {
        $this->actAs();
        $f = $this->trip();
        $id = $this->add($f, 'passeport', $f->travelers[0]->id)->json('document_ids.0');
        $this->get("/api/trip-files/{$f->id}/documents/$id/file")->assertOk();
        $this->get("/api/trip-files/{$f->id}/documents/$id/file")->assertOk();
        $this->assertSame(1, ActivityLog::where('action', 'document.passport_viewed')->count());
        $this->assertContains('Copie du passeport ouverte : Thomas Girard', array_column($this->getJson("/api/trip-files/{$f->id}")->json('history'), 'label'));
    }

    public function test_an_apporteur_never_sees_supplier_invoices_nor_other_trips(): void
    {
        $me = $this->actAs(Role::Apporteur, 'anais@get.fr');
        $ap = Apporteur::create(['name' => 'Anaïs', 'user_id' => $me->id]);
        $f = $this->trip(['apporteur_id' => $ap->id]);
        $other = $this->trip();

        $this->actAs();
        $invoice = $this->add($f, 'facture')->json('document_ids.0');
        $ticket = $this->add($f, 'billet')->json('document_ids.0');
        $theirs = $this->add($other, 'billet')->json('document_ids.0');

        $this->actAs(Role::Apporteur, 'anais@get.fr');
        $r = $this->getJson("/api/trip-files/{$f->id}")->assertOk()->assertJsonCount(1, 'documents')->assertJsonPath('documents.0.can_delete', false);
        $this->assertNotContains('Document ajouté : Facture', array_column($r->json('history'), 'label'));
        $this->get("/api/trip-files/{$f->id}/documents/$invoice/file")->assertNotFound();
        $this->get("/api/trip-files/{$f->id}/documents/$theirs/file")->assertNotFound();
        $this->get("/api/trip-files/{$other->id}/documents/$theirs/file")->assertForbidden();
        $this->part($other, (string) Str::uuid(), 0, self::PDF)->assertForbidden();
        $this->patchJson("/api/trip-files/{$f->id}/documents/$ticket", ['type' => 'facture'])->assertUnprocessable();
        $this->postJson("/api/trip-files/{$f->id}/documents/change", ['delete' => [$ticket]])->assertForbidden();
        $mine = $this->add($f, 'voucher')->assertOk()->json('document_ids.0');
        $this->postJson("/api/trip-files/{$f->id}/documents/change", ['delete' => [$mine]])->assertOk()->assertJsonCount(1, 'documents');
    }

    public function test_a_removed_traveler_takes_the_passport_along_and_brings_it_back(): void
    {
        $this->actAs();
        $f = $this->trip();
        [$thomas, $emma] = [$f->travelers[0], $f->travelers[1]];
        $this->add($f, 'passeport', $emma->id);
        $ticket = $this->add($f, 'billet', $emma->id)->json('document_ids.0');
        $r = $this->deleteJson("/api/trip-files/{$f->id}/travelers/{$emma->id}")->assertOk()->assertJsonCount(1, 'documents');
        $r = $this->postJson("/api/trip-files/{$f->id}/travelers", ['restore' => $r->json('restore')])->assertOk()->assertJsonCount(2, 'documents');
        $back = collect($r->json('travelers'))->firstWhere('first_name', 'Emma')['id'];
        $this->assertSame([$back, $back], array_column($r->json('documents'), 'traveler_id'));
        $this->assertNotSame($thomas->id, Document::find($ticket)->traveler_id);
    }

    public function test_files_are_really_erased(): void
    {
        $this->actAs();
        $f = $this->trip();
        $this->add($f, 'passeport', $f->travelers[0]->id);
        $billet = $this->add($f, 'billet')->json('document_ids.0');
        $gone = $this->add($f, 'voucher')->json('document_ids.0');
        $this->part($f, (string) Str::uuid(), 0, self::PDF); // jamais rangé
        $this->postJson("/api/trip-files/{$f->id}/documents/change", ['delete' => [$gone]])->assertOk();
        TripFile::upkeep();
        $this->assertSame(4, $this->stored()); // on peut encore défaire

        $this->travelTo('2026-12-28 10:00:00');
        TripFile::upkeep();
        $this->assertSame(2, $this->stored());

        // Six mois après le retour, la copie du passeport ; le reste demeure.
        $this->travelTo('2027-07-18 10:00:00');
        TripFile::upkeep();
        $this->assertSame([$billet], Document::withTrashed()->pluck('id')->all());
        $this->assertSame(1, $this->stored());

        // Le client supprimé (possible sans paiement), plus aucun fichier.
        $f->payments()->delete();
        $f->fresh()->sync();
        $this->postJson('/api/contacts/bulk', ['ids' => [$f->contact_id], 'action' => 'delete'])->assertSuccessful();
        $this->assertSame([0, 0], [Document::withTrashed()->count(), $this->stored()]);
    }

    public function test_without_private_storage_production_refuses_politely(): void
    {
        $this->actAs();
        $f = $this->trip();
        $this->app['env'] = 'production';
        $this->part($f, (string) Str::uuid(), 0, self::PDF)->assertStatus(503)->assertJson(['message' => 'Le stockage des documents n\'est pas encore branché.']);
        $this->getJson("/api/trip-files/{$f->id}")->assertJson(['documents_ready' => false, 'todo' => ['code' => 'ready']]);
    }
}
