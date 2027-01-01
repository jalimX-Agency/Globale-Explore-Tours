<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Exchange;
use App\Models\Import;
use App\Models\TripFile;
use App\Models\TripPayment;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ImportTest extends TestCase
{
    use RefreshDatabase;

    private User $laura;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2027-01-10 10:00');
        Sanctum::actingAs($this->laura = User::create(['name' => 'Laura', 'email' => 'laura@get.fr', 'password' => 'secret-pass-123', 'role' => Role::Direction])->fresh());
    }

    private static function row(string $name, array $with = [], ?array $trip = []): array
    {
        [$first, $last] = explode(' ', $name);

        return $with + ['client' => $name, 'line' => 2, 'first_name' => $first, 'last_name' => $last, 'email' => strtolower($first).'@example.test',
            'trip' => $trip === null ? null : $trip + ['name' => 'Villes impériales', 'departure_on' => '2025-04-12', 'return_on' => '2025-04-19', 'travelers' => 2, 'total_cents' => 436000, 'paid_cents' => 436000]];
    }

    private function send(array $rows, array $with = [])
    {
        return $this->postJson('/api/imports', $with + ['uid' => (string) Str::uuid(), 'file_name' => 'Ventes.xlsx', 'left' => 1, 'columns' => [['title' => 'Client', 'field' => 'name']], 'answers' => ['paid' => 'yes'], 'rows' => $rows]);
    }

    public function test_old_sales_come_in_finished_at_their_own_date_and_without_reminders(): void
    {
        $this->send([self::row('Julien Martin'), self::row('Julien Martin', ['phone' => '06 11 00 00 01'], ['departure_on' => '2026-12-28', 'return_on' => '2027-01-02', 'sold_on' => '2026-10-01']), self::row('Paul Vidal', [], ['paid_cents' => null])])
            ->assertCreated()->assertJsonPath('counts', ['trips' => 3, 'total_cents' => 1308000, 'created' => 2, 'known' => 0, 'already' => 0, 'left' => 1]);

        $julien = Contact::firstWhere('email', 'julien@example.test');
        $this->assertSame('06 11 00 00 01', $julien->phone); // pris dans sa deuxième ligne
        $this->assertSame('client', $julien->state());
        $f = $julien->tripFiles()->orderBy('id')->first();
        $this->assertSame(['termine', '2025-04-12', 'GE-20250412-0001', 436000, 2], [$f->status->value, $f->created_at->toDateString(), $f->reference, $f->paid_cents, $f->travelers()->count()]);
        $this->assertSame('GE-20250412-0002', Contact::firstWhere('last_name', 'Vidal')->tripFiles()->first()->reference);
        $this->assertSame('2026-10-01', TripFile::whereDate('departure_on', '2026-12-28')->first()->created_at->toDateString());
        $this->assertSame([TripPayment::UNKNOWN, '2025-04-12'], [$f->payments[0]->method, $f->payments[0]->received_on->toDateString()]);

        // Rien à faire sur ces voyages : ni départ, ni relance, ni « à remercier » pour celui rentré il y a huit jours.
        $this->assertSame([], $this->getJson('/api/departures')->json('data'));
        $this->assertSame(0, $this->getJson('/api/trip-files?filter=traiter')->json('meta.counts.traiter'));
        $this->assertSame([], $this->getJson('/api/notifications')->json('data'));
        $report = $this->getJson('/api/reports?from=2025-04-01&to=2025-04-30')->assertOk();
        $this->assertSame([872000, 0], [$report->json('sold.cents'), $report->json('owed.cents')]);
    }

    public function test_an_unknown_payment_is_never_a_debt_and_ends_with_the_first_payment(): void
    {
        $this->send([self::row('Paul Vidal', [], ['paid_cents' => null]), self::row('Nadia Exemple', [], ['departure_on' => '2027-06-01', 'return_on' => '2027-06-08', 'paid_cents' => null])])->assertCreated();
        [$old, $next] = TripFile::orderBy('id')->get()->all();
        $this->getJson("/api/trip-files/{$old->id}")->assertJsonPath('status', 'termine')->assertJsonPath('payment_unknown', true)->assertJsonPath('todo.code', 'payment_unknown')->assertJsonPath('todo.tone', 'quiet');
        $this->getJson("/api/trip-files/{$next->id}")->assertJsonPath('status', 'en_attente')->assertJsonPath('todo.code', 'payment_unknown')->assertJsonPath('todo.tone', 'warn');
        $this->assertSame('payment_unknown', $this->getJson('/api/departures')->json('data.0.missing.0.code'));
        $this->assertTrue(TripFile::sold()->whereKey($next->id)->exists());
        $this->assertSame('2027-01-10', $next->created_at->toDateString()); // pas encore parti : vendu aujourd'hui, faute de date
        $this->assertSame(0, $this->getJson('/api/reports?from=2027-01-01&to=2027-01-31')->json('owed.cents'));

        $this->postJson("/api/trip-files/{$old->id}/payments", ['amount_cents' => 100000, 'received_on' => '2025-04-01', 'method' => 'carte'])->assertOk()->assertJsonPath('payment_unknown', false)->assertJsonPath('todo.code', 'unpaid');
        $this->assertSame(336000, $this->getJson('/api/reports?from=2027-01-01&to=2027-01-31')->json('owed.cents'));

        // Le voyage à venir se termine tout seul, toujours sans dette.
        Carbon::setTestNow('2027-06-20 10:00');
        TripFile::upkeep();
        $this->assertSame('termine', $next->fresh()->status->value);
    }

    public function test_a_trip_without_a_return_date_ends_a_month_after_it_left(): void
    {
        $this->send([self::row('Alice Lemoine', [], ['return_on' => null]), self::row('Hugo Berger', [], ['departure_on' => '2027-01-08', 'return_on' => null])])->assertCreated();
        $this->assertSame(['termine', 'en_attente'], TripFile::orderBy('id')->get()->map(fn ($f) => $f->status->value)->all());
        $this->assertSame(['Hugo Berger'], $this->getJson('/api/departures')->json('data.*.client'));
        Carbon::setTestNow('2027-02-20 10:00');
        TripFile::upkeep();
        $this->assertSame(0, TripFile::where('status', 'en_attente')->count());
    }

    public function test_a_known_client_keeps_their_record_and_only_gains_the_trip(): void
    {
        $a = Apporteur::create(['name' => 'Anaïs', 'commission_rate_bp' => 1000, 'active' => true]);
        $c = Contact::create(['first_name' => 'Sofia', 'last_name' => 'Test', 'email' => 'sofia@example.test', 'apporteur_id' => $a->id]);
        $same = Contact::create(['first_name' => 'Karim', 'last_name' => 'Test', 'email' => 'karim@old.test']);
        $check = $this->postJson('/api/imports/check', ['rows' => [
            ['first_name' => 'S.', 'last_name' => 'Test', 'email' => 'SOFIA@example.test', 'departure_on' => '2025-04-12'],
            ['first_name' => 'TEST', 'last_name' => 'Karim', 'departure_on' => '2025-04-12'],
            ['first_name' => 'Zoé', 'last_name' => 'Neuve'],
        ]])->assertOk();
        $this->assertSame([$c->id, null, null], $check->json('rows.*.contact.id') + [1 => null, 2 => null]);
        $this->assertSame([$same->id], $check->json('rows.1.namesakes.*.id'));
        $this->assertSame([], $check->json('rows.2.namesakes'));

        $this->send([self::row('Sofia Test', ['address' => 'Lyon', 'notes' => 'Vendeur : Laura']), self::row('Karim Test', ['contact_id' => $same->id, 'email' => null])])
            ->assertJsonPath('counts.known', 2)->assertJsonPath('counts.created', 0);
        $this->assertNull($c->fresh()->address);
        $this->assertSame([null, null], [$c->tripFiles()->first()->apporteur_id, $c->tripFiles()->first()->commission_rate_bp]);
        $this->assertSame('Vendeur : Laura', Exchange::first()->body);

        // Le même fichier une deuxième fois : les voyages sont reconnus, et ne s'ajoutent que si on le demande.
        $this->assertTrue($this->postJson('/api/imports/check', ['rows' => [['last_name' => 'x', 'email' => 'sofia@example.test', 'departure_on' => '2025-04-12']]])->json('rows.0.contact.already'));
        $this->send([self::row('Sofia Test')])->assertJsonPath('counts.trips', 0)->assertJsonPath('counts.already', 1);
        $this->send([self::row('Sofia Test', [], ['again' => true])])->assertJsonPath('counts.trips', 1);
    }

    public function test_a_client_without_email_or_phone_can_come_in_and_be_corrected(): void
    {
        $this->send([self::row('Karim Ancien', ['email' => null], null)])->assertCreated()->assertJsonPath('counts.trips', 0)->assertJsonPath('counts.created', 1);
        $id = Contact::first()->id;
        $this->patchJson("/api/contacts/$id", ['country' => 'France'])->assertOk();
        $this->patchJson("/api/contacts/$id", ['phone' => '06 11 00 00 09'])->assertOk();
        $this->patchJson("/api/contacts/$id", ['phone' => ''])->assertStatus(422);
        $this->postJson('/api/contacts', ['last_name' => 'Nouveau'])->assertStatus(422);
    }

    public function test_it_is_all_or_nothing_and_the_same_sending_counts_once(): void
    {
        $this->send([self::row('Julien Martin'), self::row('Paul Vidal', ['line' => 7], ['return_on' => '2025-01-01'])])->assertStatus(422)
            ->assertJsonPath('message', 'Ligne 7 : le retour est avant le départ. Rien n\'a été importé.');
        $this->send([self::row('Julien Martin', ['email' => 'pas un email'])])->assertStatus(422);
        $this->send([])->assertStatus(422);
        $this->assertSame([0, 0, 0], [Contact::count(), TripFile::count(), Import::count()]);

        $uid = (string) Str::uuid();
        $id = $this->send([self::row('Julien Martin')], ['uid' => $uid])->assertCreated()->json('id');
        $this->send([self::row('Julien Martin', [], ['again' => true])], ['uid' => $uid])->assertOk()->assertJsonPath('id', $id);
        $this->assertSame(1, TripFile::count());
        $this->getJson('/api/imports')->assertJsonPath('data.0.by', 'Laura')->assertJsonPath('data.0.columns.0.field', 'name')->assertJsonPath('data.0.answers.paid', 'yes');
    }

    public function test_cancelling_takes_everything_back_except_what_was_used_since(): void
    {
        $known = Contact::create(['last_name' => 'Connue', 'email' => 'connue@example.test']);
        $id = $this->send([self::row('Julien Martin', ['notes' => 'VIP']), self::row('Omar Exemple'), self::row('Omar Exemple', [], ['departure_on' => '2025-09-01', 'return_on' => '2025-09-08']),
            self::row('Claire Connue', ['email' => 'connue@example.test', 'notes' => 'Fidèle']), self::row('Nadia Exemple')])->json('id');
        // Omar a reçu un devis ; le voyage de Nadia a été corrigé.
        $this->postJson('/api/requests', ['contact_id' => Contact::firstWhere('first_name', 'Omar')->id, 'destination' => 'Islande'])->assertSuccessful();
        $nadia = TripFile::whereRelation('contact', 'first_name', 'Nadia')->first();
        $this->putJson("/api/trip-files/{$nadia->id}", ['destination' => 'Kenya', 'departure_on' => '2025-04-12', 'return_on' => '2025-04-19', 'total_cents' => 436000])->assertOk();

        $this->getJson("/api/imports/$id/undo")->assertExactJson(['trips' => 2, 'contacts' => 1, 'kept' => ['Omar Exemple', 'Nadia Exemple']]);
        $this->postJson("/api/imports/$id/undo")->assertOk()->assertJsonPath('trips', 2);
        $this->assertSame(['Connue', 'Exemple', 'Exemple'], Contact::orderBy('id')->pluck('last_name')->all());
        $this->assertSame([3, 0, 0], [TripFile::count(), $known->tripFiles()->count(), Exchange::count()]);
        $this->assertSame(3, TripPayment::count());
        $this->postJson("/api/imports/$id/undo")->assertStatus(422);
        $this->getJson('/api/imports')->assertJsonPath('data.0.cancelled', true);
        $this->assertStringContainsString('a annulé l\'import du fichier Ventes.xlsx', implode('', $this->getJson('/api/journal?kind=suppressions')->json('data.0.text')));
    }

    public function test_only_administrators_import(): void
    {
        $id = $this->send([self::row('Julien Martin')])->json('id');
        $user = User::create(['name' => 'Anaïs', 'email' => 'a@get.fr', 'password' => 'secret-pass-123', 'role' => Role::Apporteur]);
        Apporteur::create(['name' => 'Anaïs', 'user_id' => $user->id, 'commission_rate_bp' => 1000, 'active' => true]);
        Sanctum::actingAs($user->fresh());
        $this->getJson('/api/imports')->assertForbidden();
        $this->postJson('/api/imports/check', ['rows' => [['last_name' => 'x']]])->assertForbidden();
        $this->send([self::row('Paul Vidal')])->assertForbidden();
        $this->getJson("/api/imports/$id/undo")->assertForbidden();
        $this->postJson("/api/imports/$id/undo")->assertForbidden();
    }

    public function test_an_unstated_payment_method_only_goes_back_on_an_imported_trip(): void
    {
        $this->send([self::row('Julien Martin')])->assertCreated();
        $f = TripFile::first();
        $url = "/api/trip-files/{$f->id}/payments/{$f->payments[0]->id}";
        $values = ['amount_cents' => 436000, 'received_on' => '2025-04-12', 'note' => null];
        $this->putJson($url, $values + ['method' => 'cheque'])->assertOk();
        $this->putJson($url, $values + ['method' => TripPayment::UNKNOWN])->assertOk();

        $f->forceFill(['import_id' => null])->save();
        $this->putJson($url, $values + ['method' => TripPayment::UNKNOWN])->assertJsonValidationErrors('method');
    }
}
