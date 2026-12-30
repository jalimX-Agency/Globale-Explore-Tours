<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Partner;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use App\Services\Places;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ReportTest extends TestCase
{
    use RefreshDatabase;

    private const YEAR = 'from=2026-01-01&to=2026-12-30';

    private User $laura;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-30 10:00:00');
        $this->laura = User::create(['name' => 'Laura', 'email' => 'laura@get.fr', 'password' => 'secret-pass-123', 'role' => Role::Direction])->fresh();
        Sanctum::actingAs($this->laura);
    }

    private function apporteur(string $name = 'Anaïs'): Apporteur
    {
        $u = User::create(['name' => $name, 'email' => strtolower(uniqid()).'@get.fr', 'password' => 'secret-pass-123', 'role' => Role::Apporteur]);

        return Apporteur::create(['name' => $name, 'email' => $u->email, 'user_id' => $u->id]);
    }

    private function contact(?Apporteur $a = null, ?string $country = 'France'): Contact
    {
        return Contact::create(['first_name' => 'T', 'last_name' => 'Girard', 'email' => uniqid().'@example.test', 'country' => $country, 'apporteur_id' => $a?->id]);
    }

    private function request(string $day, string $stage, ?string $destination = 'Maroc', array $extra = []): TravelRequest
    {
        $a = $extra['a'] ?? null;
        $r = new TravelRequest(['contact_id' => $this->contact($a, $extra['country'] ?? 'France')->id, 'apporteur_id' => $a?->id, 'stage' => $stage, 'source' => $extra['source'] ?? 'site', 'destination' => $destination, 'lost_reason' => $extra['why'] ?? null]);
        $r->created_at = "$day 12:00:00";
        $r->save();

        return $r;
    }

    /** @param  array<string, int>  $payments  jour => centimes */
    private function trip(string $day, int $total, array $payments = [], string $circuit = 'Maroc, désert', ?Apporteur $a = null, string $departure = '2027-06-01'): TripFile
    {
        $f = new TripFile(['reference' => 'GE-'.random_int(10000, 999999), 'contact_id' => $this->contact($a)->id, 'apporteur_id' => $a?->id, 'circuit' => $circuit, 'departure_on' => $departure, 'return_on' => date('Y-m-d', strtotime("$departure +9 days")), 'total_cents' => $total]);
        $f->created_at = "$day 23:30:00";
        $f->save();
        $f->openSeats(1);
        foreach ($payments as $on => $cents) {
            $f->payments()->create(['amount_cents' => $cents, 'received_on' => $on, 'method' => 'virement']);
        }
        $f->sync();

        return $f->fresh();
    }

    private function report(string $query = self::YEAR): array
    {
        return $this->getJson("/api/reports?$query")->assertOk()->json();
    }

    public function test_sold_received_and_owed_each_follow_their_own_date(): void
    {
        $this->trip('2026-03-31', 300000, ['2026-04-02' => 99000, '2027-01-02' => 1000]); // vendu en mars, encaissé en avril
        $this->trip('2026-12-29', 200000); // acompte attendu : pas encore une vente
        $this->trip('2025-06-10', 100000, ['2025-06-12' => 100000]);

        $r = $this->report();
        $this->assertSame([300000, 1, 200000, 1, 100000], [$r['sold']['cents'], $r['sold']['count'], $r['sold']['pending_cents'], $r['sold']['pending_count'], $r['sold']['year_before_cents']]);
        $this->assertSame([99000, 100000], [$r['received']['cents'], $r['received']['year_before_cents']]);
        $this->assertSame([400000, 0, 2], [$r['owed']['cents'], $r['owed']['late_cents'], count($r['owed']['lines'])]);
        $months = collect($r['months'])->keyBy('month');
        $this->assertCount(12, $months);
        $this->assertSame([300000, 0], [$months['2026-03']['sold_cents'], $months['2026-03']['received_cents']]);
        $this->assertSame([0, 99000], [$months['2026-04']['sold_cents'], $months['2026-04']['received_cents']]);
        $this->assertSame($r['sold']['cents'], $months->where('inside', true)->sum('sold_cents'));

        // Le tableau de bord dit la même chose : 300 000 vendus cette année, 100 000 avant.
        $this->assertSame(400000, $this->getJson('/api/dashboard')->assertOk()->json('revenue_cents'));
    }

    public function test_one_month_narrows_everything_but_the_chart(): void
    {
        $this->trip('2026-03-31', 300000, ['2026-04-02' => 99000]);
        $this->trip('2026-05-02', 100000, ['2026-05-02' => 100000]);
        $r = $this->report(self::YEAR.'&month=2026-05');
        $this->assertSame(['2026-05-01', '2026-05-31', 100000, 100000], [$r['from'], $r['to'], $r['sold']['cents'], $r['received']['cents']]);
        $this->assertSame(400000, collect($r['months'])->sum('sold_cents'));
        $this->assertCount(24, $this->report('from=2020-01-01&to=2026-12-30')['months']);
    }

    public function test_a_cancelled_trip_leaves_the_sales_and_its_refund_leaves_the_money(): void
    {
        $f = $this->trip('2026-10-05', 100000, ['2026-10-06' => 100000]);
        $this->postJson("/api/trip-files/{$f->id}/cancel", ['by' => 'client', 'reason' => 'Santé', 'refund_cents' => 85000])->assertOk();
        $this->assertSame([0, 100000], [$this->report()['sold']['cents'], $this->report()['received']['cents']]); // promis, pas encore rendu
        $this->postJson("/api/trip-files/{$f->id}/refund", ['done' => true])->assertOk();
        $r = $this->report();
        $this->assertSame([15000, 0], [$r['received']['cents'], $r['owed']['cents']]);
        $this->assertSame(-85000, collect($r['months'])->firstWhere('month', '2026-12')['received_cents']);
    }

    public function test_late_money_comes_first(): void
    {
        $this->trip('2026-12-01', 100000, ['2026-12-02' => 33000], departure: '2027-05-01');
        $late = $this->trip('2026-06-01', 200000, ['2026-06-02' => 66000], departure: '2027-01-20'); // solde attendu le 11 décembre
        $o = $this->report()['owed'];
        $this->assertSame([$late->id, true, '2026-12-11', 'balance', 134000], [$o['lines'][0]['id'], $o['lines'][0]['late'], $o['lines'][0]['due_on'], $o['lines'][0]['waits_for'], $o['late_cents']]);
    }

    public function test_each_split_adds_up_and_opens_on_its_lines(): void
    {
        $a = $this->apporteur();
        $this->request('2026-02-01', 'gagne', 'Maroc, villes impériales');
        $this->request('2026-02-02', 'perdu', 'Marrakech', ['why' => 'Prix', 'country' => 'UK']);
        $this->request('2026-02-03', 'perdu', 'MAROC', ['why' => 'prix ', 'country' => 'Royaume-Uni']);
        $this->request('2026-02-04', 'nouveau', null, ['a' => $a, 'source' => 'apporteur', 'country' => null]);
        $this->request('2025-02-04', 'nouveau');
        $t = $this->trip('2026-02-05', 300000, ['2026-02-06' => 99000]);
        $u = $this->trip('2026-02-07', 100000, ['2026-02-08' => 33000], 'Croisière surprise', $a);
        $p = Partner::create(['name' => 'Atlas', 'runs_trips' => true]);
        $t->partners()->attach($p, ['role' => 'organise']);

        $r = $this->report();
        $this->assertSame([4, 1, 1, 2, [['label' => 'Prix', 'count' => 2]]], array_values($r['requests']));
        foreach ($r['groups'] as $by => $rows) {
            $this->assertSame(400000, array_sum(array_column($rows, 'cents')), $by);
            $by === 'partner' || $this->assertSame(4, array_sum(array_column($rows, 'requests')), $by);
            foreach ($rows as $row) {
                $lines = $this->getJson('/api/reports/lines?'.self::YEAR."&by=$by&key=".urlencode($row['key']))->assertOk()->json();
                $this->assertSame([$row['trips'], $row['requests']], [count($lines['trips']), count($lines['requests'])], "$by {$row['label']}");
            }
        }
        $this->assertSame(['Maroc', 3, 1, 300000], array_values(array_diff_key($r['groups']['destination'][0], ['key' => 0, 'trips' => 0])));
        $this->assertSame(['Maroc', 'Autres', 'À préciser'], array_column($r['groups']['destination'], 'label'));
        $this->assertSame(2, collect($r['groups']['country'])->firstWhere('label', 'Royaume-Uni')['requests']);
        $this->assertSame(['Atlas', 'Sans agence'], array_column($r['groups']['partner'], 'label'));
        $this->assertSame($u->id, $this->getJson('/api/reports/lines?'.self::YEAR."&by=apporteur&key={$a->id}")->json('trips.0.id'));
    }

    public function test_an_apporteur_gets_their_requests_and_no_amount(): void
    {
        $a = $this->apporteur();
        $this->request('2026-02-01', 'gagne', 'Japon', ['a' => $a]);
        $this->request('2026-02-02', 'nouveau', 'Maroc');
        $this->trip('2026-02-05', 300000, ['2026-02-06' => 99000], a: $a);
        Sanctum::actingAs($a->user);

        $r = $this->report();
        $this->assertSame([1, 1], [$r['requests']['total'], $r['requests']['won']]);
        $this->assertSame(['destination', 'source', 'country'], array_keys($r['groups']));
        $lines = $this->getJson('/api/reports/lines?'.self::YEAR.'&by=destination&key=Japon')->assertOk()->json();
        $this->assertCount(1, $lines['requests']);
        $this->assertDoesNotMatchRegularExpression('/cents|300000|99000|trips/', json_encode([$r, $lines]));
        $this->getJson('/api/reports/lines?'.self::YEAR.'&by=apporteur&key=0')->assertStatus(422);

        foreach (['ventes', 'paiements', 'commissions', 'demandes,ventes'] as $s) {
            $this->getJson('/api/reports/export?'.self::YEAR."&sheets=$s")->assertForbidden();
        }
        $sheet = $this->getJson('/api/reports/export?'.self::YEAR.'&sheets=demandes')->assertOk()->json('sheets.0');
        $this->assertCount(1, $sheet['rows']);
        $this->assertNotContains('money', array_column($sheet['columns'], 1));
    }

    public function test_the_export_matches_the_page_and_is_journaled(): void
    {
        $a = $this->apporteur();
        $this->request('2026-02-01', 'perdu', 'Japon', ['why' => 'Prix']);
        $paid = $this->trip('2026-02-05', 300000, ['2026-02-06' => 300000], a: $a);
        $this->trip('2026-03-05', 100000, ['2026-03-06' => 33000], a: $a);
        $gone = $this->trip('2026-04-05', 200000, ['2026-04-06' => 200000], a: $a);
        $this->postJson("/api/apporteurs/{$a->id}/payouts", ['trip_ids' => [$gone->id], 'expected_cents' => 20000, 'paid_on' => '2026-12-30', 'method' => 'virement', 'invoice_number' => 'F1'])->assertCreated();
        $this->postJson("/api/trip-files/{$gone->id}/cancel", ['by' => 'client', 'reason' => 'Santé', 'refund_cents' => 50000])->assertOk();
        $this->postJson("/api/trip-files/{$gone->id}/refund", ['done' => true])->assertOk();

        $r = $this->report();
        $out = $this->getJson('/api/reports/export?'.self::YEAR.'&sheets=ventes,paiements,commissions,demandes')->assertOk()->json('sheets');
        foreach ($out as $i => $s) {
            $this->assertCount($r['exports'][$i]['count'], $s['rows'], $s['name']);
            foreach ($s['rows'] as $row) {
                $this->assertCount(count($s['columns']), $row, $s['name']);
            }
        }
        $col = fn (int $i, string $name) => array_column($out[$i]['rows'], array_search($name, array_column($out[$i]['columns'], 0)));
        $this->assertSame(['Oui', 'Oui', 'Non'], $col(0, 'Compté dans Vendu'));
        $this->assertSame([300000 + 100000, 483000], [$r['sold']['cents'], $r['received']['cents']]);
        $this->assertSame(483000, array_sum($col(1, 'Montant')));
        $this->assertSame(['À verser', 'À venir', 'À déduire'], $col(2, 'État'));
        $this->assertSame([30000, 10000, -20000], $col(2, 'Reste'));
        $this->assertSame($paid->reference, $col(2, 'Dossier')[0]);

        $log = ActivityLog::where('action', 'report.exported')->sole();
        $this->assertSame([$this->laura->id, 3], [$log->user_id, $log->after['rows']['ventes']]);
        $this->getJson('/api/reports/export?'.self::YEAR.'&sheets=')->assertStatus(422);
        $this->getJson('/api/reports/export?'.self::YEAR.'&sheets=clients')->assertForbidden();
    }

    public function test_wrong_dates_are_refused(): void
    {
        $this->getJson('/api/reports?from=2026-05-02&to=2026-05-01')->assertStatus(422)->assertJsonPath('errors.to.0', 'La fin est avant le début.');
        $this->getJson('/api/reports?from=2027-05-02&to=2027-05-03')->assertStatus(422);
        $this->getJson('/api/reports?from=hier&to=2026-05-01')->assertStatus(422);
        $this->assertSame('2026-12-30', $this->report('from=2026-05-02&to=2030-01-01')['to']);
        $this->assertSame(0, $this->report('from=2020-01-01&to=2020-01-02')['sold']['cents']);
    }

    public function test_an_apporteur_asks_for_a_report_with_amounts(): void
    {
        $this->postJson('/api/reports/ask', ['message' => 'x'])->assertForbidden();
        $a = $this->apporteur();
        Sanctum::actingAs($a->user);
        $this->postJson('/api/reports/ask', ['message' => ' '])->assertStatus(422)->assertJsonPath('message', 'Écrivez ce dont vous avez besoin.');
        $this->postJson('/api/reports/ask', ['message' => "Mes ventes\nau Maroc"])->assertNoContent();
        $this->assertSame([], $this->getJson('/api/notifications')->json('data'));
        foreach (range(1, 4) as $_) {
            $this->postJson('/api/reports/ask', ['message' => 'encore'])->assertNoContent();
        }
        $this->postJson('/api/reports/ask', ['message' => 'encore'])->assertStatus(429);

        Sanctum::actingAs($this->laura);
        $n = collect($this->getJson('/api/notifications')->json('data'))->firstWhere('detail', '« Mes ventes au Maroc »');
        $this->assertSame(['Anaïs demande un rapport avec montants', false, ['type' => 'apporteur', 'id' => $a->id]], [$n['title'], $n['read'], $n['target']]);
    }

    public function test_a_free_text_is_filed_under_its_country(): void
    {
        foreach ([
            'Maroc, désert et Marrakech' => 'Maroc', 'Bali' => 'Indonésie', 'Week-end à Lisbonne' => 'Portugal', 'Amman à Pétra et au Wadi Rum' => 'Jordanie',
            'Combiné Jordanie et ÉGYPTE' => 'Égypte, Jordanie', 'Tanzanie et Zanzibar' => 'Tanzanie', 'Guinée équatoriale' => 'Guinée équatoriale', 'Nigeria' => 'Nigeria', 'Niger' => 'Niger',
            'Espagne : Séville et Grenade' => 'Espagne', 'Grenade' => 'Grenade', 'Morocco' => 'Maroc', 'Croisière' => 'Autres', '???' => 'Autres', '' => null,
        ] as $text => $country) {
            $this->assertSame($country, Places::country($text), $text);
        }
        $this->assertNull(Places::country(null));
    }
}
