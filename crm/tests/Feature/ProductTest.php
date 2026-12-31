<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProductTest extends TestCase
{
    use RefreshDatabase;

    private const TRANSFER = ['name' => 'Transfert aéroport', 'type' => 'transport', 'destination' => 'Maroc', 'price_cents' => 4500, 'unit' => 'voyage', 'vat_rate' => 0];

    protected function setUp(): void
    {
        parent::setUp();
        Sanctum::actingAs(User::create(['name' => 'Laura', 'email' => 'laura@get.fr', 'password' => 'secret-pass-123', 'role' => Role::Direction])->fresh());
    }

    public function test_a_product_is_added_corrected_and_never_doubled(): void
    {
        $id = $this->postJson('/api/products', ['name' => ' Transfert aéroport '] + self::TRANSFER)->assertCreated()->assertJsonPath('name', 'Transfert aéroport')->json('id');
        $this->postJson('/api/products', ['name' => 'TRANSFERT  AEROPORT'] + self::TRANSFER)->assertStatus(409)->assertJsonPath('duplicate_id', $id)->assertJsonPath('message', 'Cette prestation existe déjà.');
        $this->postJson('/api/products', ['name' => ''] + self::TRANSFER)->assertStatus(422)->assertJsonPath('errors.name.0', 'Donnez un nom à la prestation.');
        $this->postJson('/api/products', ['name' => 'X', 'vat_rate' => 5] + self::TRANSFER)->assertStatus(422);
        $this->postJson('/api/products', ['name' => 'X', 'type' => 'autre'] + self::TRANSFER)->assertStatus(422);
        // Sans prix ni destination : vendu partout, le prix se saisit dans chaque devis.
        $this->postJson('/api/products', ['name' => 'Assistance', 'destination' => null, 'price_cents' => null] + self::TRANSFER)->assertCreated()->assertJsonPath('price_cents', null);

        $this->putJson("/api/products/$id", ['price_cents' => 5000] + self::TRANSFER)->assertOk()->assertJsonPath('price_cents', 5000);
        $this->putJson("/api/products/$id", ['name' => 'assistance'] + self::TRANSFER)->assertStatus(409);
        $this->assertSame(['Assistance', 'Transfert aéroport'], $this->getJson('/api/products')->assertOk()->json('data.*.name'));
        $this->assertSame([['Prix de vente', '45 €', '50 €']], array_map(fn ($c) => array_map(fn ($t) => preg_replace('/\s/u', ' ', $t), $c), $this->getJson('/api/journal?kind=voyages')->json('data.0.changes')));
    }

    public function test_a_deletion_can_be_undone_unless_the_name_was_taken(): void
    {
        [$a, $b] = [Product::create(self::TRANSFER), Product::create(['name' => 'Bivouac'] + self::TRANSFER)];
        $ids = [$a->id, $b->id];
        $this->postJson('/api/products/bulk', ['ids' => $ids, 'action' => 'delete'])->assertOk()->assertJson(['done' => 2, 'kept' => []]);
        $this->assertSame([], $this->getJson('/api/products')->json('data'));
        $this->putJson("/api/products/{$a->id}", self::TRANSFER)->assertNotFound();

        $this->postJson('/api/products', ['name' => 'bivouac'] + self::TRANSFER)->assertCreated();
        $this->postJson('/api/products/bulk', ['ids' => $ids, 'action' => 'restore'])->assertJson(['done' => 1, 'kept' => ['Bivouac']]);
        $this->assertSame(['bivouac', 'Transfert aéroport'], $this->getJson('/api/products')->json('data.*.name'));
        $this->assertSame(['name' => 'Transfert aéroport'], ActivityLog::where('action', 'product.restored')->first()->before);
    }

    public function test_an_apporteur_reads_them_and_changes_nothing(): void
    {
        $p = Product::create(self::TRANSFER);
        Sanctum::actingAs(User::create(['name' => 'Anaïs', 'email' => 'a@example.test', 'password' => 'secret-pass-123', 'role' => Role::Apporteur])->fresh());

        $this->getJson('/api/products')->assertOk()->assertJsonCount(1, 'data');
        $this->postJson('/api/products', self::TRANSFER)->assertForbidden();
        $this->putJson("/api/products/{$p->id}", self::TRANSFER)->assertForbidden();
        $this->postJson('/api/products/bulk', ['ids' => [$p->id], 'action' => 'delete'])->assertForbidden();
    }
}
