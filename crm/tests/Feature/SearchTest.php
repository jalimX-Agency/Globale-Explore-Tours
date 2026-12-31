<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Partner;
use App\Models\Quote;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SearchTest extends TestCase
{
    use RefreshDatabase;

    private Apporteur $anais;

    private Contact $lopez;

    private TripFile $trip;

    private Quote $quote;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-30 10:00:00');
        Sanctum::actingAs(User::create(['name' => 'Laura', 'email' => 'laura@get.fr', 'password' => 'secret-pass-123', 'role' => Role::Direction])->fresh());
        $u = User::create(['name' => 'Anaïs', 'email' => 'anais@get.fr', 'password' => 'secret-pass-123', 'role' => Role::Apporteur])->fresh();
        $this->anais = Apporteur::create(['name' => 'Anaïs', 'email' => $u->email, 'user_id' => $u->id]);

        $this->lopez = Contact::create(['first_name' => 'Inés', 'last_name' => 'López', 'email' => 'ines@example.test', 'phone' => '06 12 34 56 78', 'country' => 'Espagne']);
        $r = TravelRequest::create(['contact_id' => $this->lopez->id, 'stage' => 'nouveau', 'source' => 'site', 'destination' => 'Jordanie']);
        $this->quote = Quote::create(['travel_request_id' => $r->id, 'subject' => 'Voyage', 'destination' => 'Jordanie']);
        $this->trip = TripFile::create(['reference' => 'GE-2026-0003', 'contact_id' => $this->lopez->id, 'circuit' => 'Jordanie', 'departure_on' => '2027-06-01', 'return_on' => '2027-06-10', 'total_cents' => 200000]);
        $this->trip->travelers()->create(['first_name' => 'Bruno', 'last_name' => 'Keller']);
        $this->trip->fresh()->sync();
        Partner::create(['name' => 'Désert Évasion', 'country' => 'Maroc', 'runs_trips' => true]);
    }

    private function find(string $q): array
    {
        $r = $this->getJson('/api/search?q='.urlencode($q))->assertOk()->json();

        return array_map(fn ($g) => $g['total'], $r) + ['raw' => $r];
    }

    public function test_finds_by_name_phone_reference_and_traveler(): void
    {
        $all = $this->find('lopez');
        $this->assertSame([1, 1, 1, 0], [$all['contacts'], $all['trips'], $all['quotes'], $all['partners']]);
        $this->assertSame(1, $this->find('+33 6 12 34')['contacts']);
        $this->assertSame(1, $this->find('0612345678')['trips']);

        $short = $this->find('0003');
        $this->assertSame([0, 1], [$short['contacts'], $short['trips']]);
        $this->assertSame(1, $this->find(mb_strtolower($this->quote->reference))['quotes']);

        $by = $this->find('keller');
        $this->assertSame([0, 1], [$by['contacts'], $by['trips']]);
        $this->assertSame('Bruno Keller', $by['raw']['trips']['rows'][0]['traveler']);
        $this->assertSame(1, $this->find('desert evasion')['partners']);
        $this->assertSame(0, $this->find('%')['contacts']);
    }

    public function test_archived_clients_come_last_and_more_than_five_are_counted(): void
    {
        foreach (range(1, 7) as $i) {
            Contact::create(['last_name' => 'Martin', 'first_name' => "N$i", 'email' => "m$i@example.test", 'archived_at' => $i === 7 ? now() : null]);
        }
        $r = $this->find('martin')['raw']['contacts'];
        $this->assertSame([7, 6], [$r['total'], $r['listed']]);
        $this->assertCount(5, $r['rows']);
        $this->assertNotContains(true, array_column($r['rows'], 'archived'));
        $this->assertTrue($this->find('n7')['raw']['contacts']['rows'][0]['archived']);
    }

    public function test_an_apporteur_only_finds_their_own_clients(): void
    {
        $own = Contact::create(['last_name' => 'López', 'first_name' => 'Marc', 'email' => 'marc@example.test', 'apporteur_id' => $this->anais->id]);
        Sanctum::actingAs($this->anais->user);
        $r = $this->find('lopez');
        $this->assertSame([1, 0, 0, 0], [$r['contacts'], $r['trips'], $r['quotes'], $r['partners']]);
        $this->assertSame($own->id, $r['raw']['contacts']['rows'][0]['id']);
        $this->assertSame(0, $this->find('0612345678')['contacts']);
        $this->assertSame(0, $this->find('desert')['partners']);

        $partner = Partner::first()->id;
        $seen = $this->getJson("/api/search?seen=c{$this->lopez->id},c$own->id,d{$this->trip->id},q{$this->quote->id},a$partner")->assertOk()->json('seen');
        $this->assertSame([$own->id], array_column($seen, 'id'));
    }

    public function test_the_records_seen_last_come_back_in_their_order(): void
    {
        $seen = $this->getJson("/api/search?seen=d{$this->trip->id},x9,c{$this->lopez->id},c99999")->assertOk()->json('seen');
        $this->assertSame([['trips', 'GE-2026-0003'], ['contacts', 'Inés López']], array_map(fn ($s) => [$s['group'], $s['title']], $seen));
    }
}
