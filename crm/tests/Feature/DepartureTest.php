<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Document;
use App\Models\Partner;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DepartureTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2027-01-14 10:00:00');
        Sanctum::actingAs(User::create(['name' => 'Laura', 'email' => 'laura@get.fr', 'password' => 'secret-pass-123', 'role' => Role::Direction])->fresh());
    }

    /** Payé en entier et complet, sauf ce qu'on lui retire. */
    private function trip(string $name, ?string $from, ?string $to, int $paid = 300000, bool $complete = true, ?Apporteur $a = null): TripFile
    {
        $c = Contact::create(['first_name' => 'T', 'last_name' => $name, 'phone' => '+33 6 00 00 00 01', 'apporteur_id' => $a?->id]);
        $f = TripFile::create(['reference' => 'GE-20261201-'.random_int(1000, 9999), 'contact_id' => $c->id, 'apporteur_id' => $a?->id, 'circuit' => 'Maroc', 'departure_on' => $from, 'return_on' => $to, 'total_cents' => 300000]);
        $f->forceFill(['created_at' => '2026-10-01'])->save();
        $f->openSeats(1);
        if ($complete) {
            $f->travelers()->update(['first_name' => 'T', 'last_name' => $name, 'birth_date' => '1990-01-01']);
        }
        if ($paid) {
            $f->payments()->create(['amount_cents' => $paid, 'received_on' => '2026-10-02', 'method' => 'virement']);
        }
        $f->fresh()->sync();

        return $f->fresh();
    }

    private function codes(TripFile $f): array
    {
        return array_column($f->fresh()->missing(), 'tone', 'code');
    }

    public function test_the_list_runs_from_those_away_to_those_without_a_date(): void
    {
        $this->trip('Passé', '2027-01-01', '2027-01-13');
        $this->trip('Annulé', '2027-02-01', '2027-02-08')->forceFill(['cancelled_on' => '2027-01-02', 'status' => 'annule'])->save();
        $this->trip('Plus tard', '2027-02-14', '2027-02-20');
        $this->trip('Mois', '2027-02-13', '2027-02-20');
        $this->trip('Septième', '2027-01-21', '2027-01-28');
        $this->trip('Semaine', '2027-01-20', '2027-01-28');
        $this->trip('Aujourd\'hui', '2027-01-14', '2027-01-20');
        $this->trip('Parti', '2027-01-10', '2027-01-14');
        $this->trip('Sans date', null, null);

        $rows = collect($this->getJson('/api/departures')->assertOk()->json('data'));
        $this->assertEqualsCanonicalizing(['T Parti away', 'T Aujourd\'hui week', 'T Semaine week', 'T Septième month', 'T Mois month', 'T Plus tard later', 'T Sans date undated'], $rows->map(fn ($r) => $r['client'].' '.$r['group'])->all());
        $this->assertSame(['T Aujourd\'hui', 'T Semaine', 'T Septième'], $this->getJson('/api/dashboard')->json('departures.*.client'));
        $this->assertSame('+33 6 00 00 00 01', $rows->first()['phone']);
    }

    public function test_everything_missing_is_said_at_once(): void
    {
        $this->assertSame([], $this->codes($this->trip('Prêt', '2027-03-20', '2027-03-28')));
        // L'acompte seul est arrivé : le solde n'est pas encore dû, puis il est en retard.
        $this->assertSame(['balance' => 'quiet'], $this->codes($this->trip('A', '2027-04-20', '2027-04-28', 99000)));
        $this->assertSame(['balance_late' => 'late', 'travelers' => 'warn', 'documents_missing' => 'warn'], $this->codes($this->trip('B', '2027-02-01', '2027-02-08', 99000, false)));
        $this->assertSame(['deposit' => 'warn', 'travelers' => 'warn'], $this->codes($this->trip('C', '2027-04-20', '2027-04-28', 0, false)));
        $this->assertSame('late', $this->codes($this->trip('D', '2027-01-16', '2027-01-20', 0))['deposit']);
        $this->assertSame(['dates' => 'warn'], array_intersect_key($this->codes($this->trip('E', null, null)), ['dates' => 1]));
        // En voyage, seul l'argent compte encore.
        $this->assertSame(['balance_late' => 'late'], $this->codes($this->trip('F', '2027-01-12', '2027-01-20', 99000, false)));

        // Les billets : à ajouter dans les 30 jours, puis à envoyer.
        $f = $this->trip('H', '2027-02-13', '2027-02-20');
        $this->assertSame(['documents_missing' => 'warn'], $this->codes($f));
        $d = Document::create(['uid' => (string) Str::uuid(), 'trip_file_id' => $f->id, 'type' => 'billet', 'name' => 'Billet', 'mime' => 'application/pdf', 'size' => 1, 'parts' => 1, 'path' => 'x', 'saved_at' => now()]);
        $this->assertSame(['documents' => 'warn'], $this->codes($f));
        $d->forceFill(['sent_at' => now()])->save();
        $this->assertSame([], $this->codes($f));

        $f = $this->trip('G', '2027-02-20', '2027-02-27');
        $f->travelers()->first()->update(['passport_expires_on' => '2027-02-26']);
        $this->assertSame(['passport_expired' => 'late'], $this->codes($f));
        $f->travelers()->first()->update(['passport_expires_on' => '2027-02-27']);
        $this->assertSame(['passport' => 'warn'], $this->codes($f));
    }

    public function test_an_apporteur_sees_only_theirs_and_the_agency_that_runs_the_trip(): void
    {
        $user = User::create(['name' => 'Anaïs', 'email' => 'a@example.test', 'password' => 'secret-pass-123', 'role' => Role::Apporteur])->fresh();
        $a = Apporteur::create(['name' => 'Anaïs', 'user_id' => $user->id, 'commission_rate_bp' => 1000]);
        $mine = $this->trip('Mien', '2027-02-01', '2027-02-08', 300000, true, $a);
        $this->trip('Autre', '2027-01-20', '2027-02-08');
        $mine->partners()->attach(Partner::create(['name' => 'Atlas', 'runs_trips' => true])->id, ['role' => 'organise']);
        $mine->partners()->attach(Partner::create(['name' => 'Nippon', 'sends_clients' => true])->id, ['role' => 'envoie']);
        Sanctum::actingAs($user);

        $this->getJson('/api/departures')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.client', 'T Mien')->assertJsonPath('data.0.agencies', ['Atlas'])->assertJsonPath('people', []);
        $this->assertSame(['T Mien'], $this->getJson('/api/dashboard')->json('departures.*.client'));
    }
}
