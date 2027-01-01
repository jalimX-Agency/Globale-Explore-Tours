<?php

namespace App\Services;

use App\Enums\ContactSource;
use App\Enums\RequestStage;
use App\Enums\TripFileStatus;
use App\Models\Apporteur;
use App\Models\CommissionPayoutLine;
use App\Models\Contact;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\TripPayment;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Les chiffres d'une période. Vendu : à la date de création du dossier, une fois l'acompte reçu (TripFile::scopeSold).
 * Encaissé : les paiements à leur date, moins les remboursements à la leur. Un apporteur n'a que ses demandes, et
 * aucun montant : les champs n'existent pas pour lui, ils ne sont pas masqués (3.2, RG24).
 */
final class Reports
{
    /** Le graphique montre au moins un an, pour comparer, et reste lisible. */
    private const MONTHS = [12, 24];

    private const REASONS = 5;

    /** Un long rapport se lit par morceaux : tout charger d'un coup dépasserait la mémoire du serveur. */
    private const CHUNK = 1000;

    private const CLIENT = 'contact:id,civility,first_name,last_name,country,source';

    private const METHODS = ['virement' => 'Virement', 'carte' => 'Carte bancaire', 'especes' => 'Espèces', 'cheque' => 'Chèque', TripPayment::UNKNOWN => 'Non précisé'];

    public Carbon $from;

    public Carbon $to;

    /** `month` (« 2026-11 ») resserre tout sur un mois ; le graphique, lui, garde la période. */
    public function __construct(private User $user, private Carbon $start, private Carbon $end, public ?string $month = null)
    {
        $this->from = $month ? Carbon::createFromFormat('Y-m-d', "$month-01")->startOfDay() : $start->copy()->startOfDay();
        $this->to = $month ? $this->from->copy()->endOfMonth() : $end->copy()->endOfDay();
    }

    public function summary(): array
    {
        $requests = $this->tally();
        $out = [
            'from' => $this->from->toDateString(), 'to' => $this->to->toDateString(), 'month' => $this->month,
            'requests' => self::outcome($requests),
            'exports' => $this->exports(),
        ];
        if (! $this->user->isAdmin()) {
            return $out + ['groups' => $this->groups(['destination', 'source', 'country'], $requests, null)];
        }

        $sum = fn (Builder $q) => $q->toBase()->selectRaw('count(*) as n, coalesce(sum(total_cents), 0) as cents')->first();
        $sold = $sum($this->trips()->sold());
        $waiting = $sum($this->trips()->where('status', TripFileStatus::Pending));
        $counted = $sum($this->trips()->sold()->where('status', TripFileStatus::Pending)); // déjà dans « Vendu »
        $before = [$this->from->copy()->subYearNoOverflow(), $this->to->copy()->subYearNoOverflow()->endOfDay()];

        return $out + [
            'sold' => [
                'cents' => (int) $sold->cents, 'count' => (int) $sold->n,
                'pending_cents' => (int) ($waiting->cents - $counted->cents), 'pending_count' => (int) ($waiting->n - $counted->n),
                'year_before_cents' => (int) TripFile::query()->sold()->whereBetween('created_at', $before)->sum('total_cents'),
            ],
            'received' => ['cents' => self::cash($this->from, $this->to)->sum('cents'), 'year_before_cents' => self::cash(...$before)->sum('cents')],
            'owed' => self::owed(),
            'months' => $this->months(),
            'groups' => $this->groups(['destination', 'source', 'apporteur', 'country'], $requests, $this->tripTally()) + ['partner' => $this->byPartner()],
        ];
    }

    /** Les voyages et les demandes derrière une ligne de « D'où viennent les ventes ». */
    public function lines(string $by, string $key): array
    {
        $is = fn ($x) => in_array($key, array_map(fn ($g) => (string) $g[0], self::belongs($by, $x)), true);
        $requests = $by === 'partner' ? collect() : $this->requests()->with([self::CLIENT, 'apporteur:id,name'])->latest()->latest('id')->lazy(self::CHUNK)->filter($is);
        $out = ['requests' => $requests->map(fn (TravelRequest $r) => [
            'id' => $r->id, 'contact_id' => $r->contact_id, 'client' => $r->contact->fullName(), 'destination' => $r->destination,
            'date' => $r->created_at->toDateString(), 'state' => self::state($r), 'reason' => $r->lost_reason,
        ])->values()->collect()];
        if ($this->user->isAdmin()) {
            $trips = $this->trips()->sold()->with([self::CLIENT, 'travelRequest:id,source', 'apporteur:id,name', 'partners:id,name'])->latest()->latest('id')->lazy(self::CHUNK);
            $out['trips'] = $trips->filter($is)->map(fn (TripFile $f) => [
                'id' => $f->id, 'client' => $f->contact->fullName(), 'destination' => $f->circuit,
                'date' => $f->created_at->toDateString(), 'total_cents' => $f->total_cents,
            ])->values()->collect();
        }

        return $out;
    }

    private function requests(): Builder
    {
        return TravelRequest::query()->visibleTo($this->user)->whereBetween('created_at', [$this->from, $this->to]);
    }

    /** Les demandes, comptées par la base : une ligne par combinaison, `n` demandes dedans. Une agence peut en avoir des milliers. */
    private function tally(): Collection
    {
        $one = $this->requests()->select(['travel_requests.id', 'stage', 'source', 'destination', 'lost_reason', 'apporteur_id'])
            ->selectSub(Contact::query()->select('country')->whereColumn('contacts.id', 'travel_requests.contact_id')->toBase(), 'country');
        $columns = ['stage', 'source', 'destination', 'lost_reason', 'apporteur_id', 'country'];

        return TravelRequest::query()->fromSub($one, 'r')->select($columns)->selectRaw('count(*) as n')->groupBy($columns)->orderByRaw('min(id)')->with('apporteur:id,name')->get()
            ->each(fn (TravelRequest $r) => $r->setRelation('contact', (new Contact)->forceFill(['country' => $r->country])));
    }

    /** Les voyages vendus, comptés de la même façon : `n` voyages et `cents` par combinaison. */
    private function tripTally(): Collection
    {
        $of = fn (string $model, string $column, string $key) => $model::query()->select($column)->whereColumn((new $model)->getTable().'.id', "trip_files.$key")->toBase();
        $one = $this->trips()->sold()->select(['trip_files.id', 'circuit', 'apporteur_id', 'total_cents'])->selectSub($of(Contact::class, 'country', 'contact_id'), 'country')
            ->selectSub($of(TravelRequest::class, 'source', 'travel_request_id'), 'asked')->selectSub($of(Contact::class, 'source', 'contact_id'), 'source');
        $columns = ['circuit', 'apporteur_id', 'country', 'asked', 'source'];

        return TripFile::query()->fromSub($one, 'f')->select($columns)->selectRaw('count(*) as n, sum(total_cents) as cents')->groupBy($columns)->orderByRaw('min(id)')->with('apporteur:id,name')->get()
            ->each(fn (TripFile $f) => $f->setRelation('contact', (new Contact)->forceFill(['country' => $f->country, 'source' => $f->source]))
                ->setRelation('travelRequest', $f->asked === null ? null : (new TravelRequest)->forceFill(['source' => $f->asked])));
    }

    /** Une même agence peut avoir envoyé le client et organiser le voyage : elle compte une fois. */
    private function byPartner(): array
    {
        $links = DB::query()->fromSub($this->trips()->sold()->select(['trip_files.id', 'total_cents']), 't')
            ->leftJoin('partner_trip_file as link', 'link.trip_file_id', '=', 't.id')->leftJoin('partners', 'partners.id', '=', 'link.partner_id')
            ->distinct()->select(['t.id as trip', 't.total_cents', 'partners.id as partner', 'partners.name']);
        $rows = DB::query()->fromSub($links, 'l')->groupBy('partner', 'name')->selectRaw('partner, name, count(*) as n, sum(total_cents) as cents')->get()
            ->map(fn ($l) => ['key' => (string) ($l->partner ?? 0), 'label' => $l->name ?? 'Sans agence', 'requests' => 0, 'won' => 0, 'trips' => (int) $l->n, 'cents' => (int) $l->cents]);

        return self::ranked($rows);
    }

    private function trips(): Builder
    {
        return TripFile::query()->visibleTo($this->user)->whereBetween('created_at', [$this->from, $this->to]);
    }

    private static function state(TravelRequest $r): string
    {
        return match ($r->stage) {
            RequestStage::Won => 'won', RequestStage::Lost => 'lost', default => 'live',
        };
    }

    private static function outcome(Collection $requests): array
    {
        $n = $requests->groupBy(fn (TravelRequest $r) => self::state($r))->map(fn (Collection $g) => (int) $g->sum('n'));
        // « Trop cher » et « trop cher » sont le même motif.
        $reasons = $requests->where('stage', RequestStage::Lost)->groupBy(fn (TravelRequest $r) => mb_strtolower(trim($r->lost_reason ?? '')) ?: 'sans motif')
            ->map(fn (Collection $g, string $k) => ['label' => Str::ucfirst(trim($g->first()->lost_reason ?? '')) ?: 'Sans motif', 'count' => (int) $g->sum('n')])
            ->sortByDesc('count')->values();
        if ($reasons->count() > self::REASONS + 1) {
            $reasons = $reasons->take(self::REASONS)->push(['label' => 'Autres motifs', 'count' => $reasons->skip(self::REASONS)->sum('count')]);
        }

        return ['total' => (int) $requests->sum('n'), 'won' => $n['won'] ?? 0, 'live' => $n['live'] ?? 0, 'lost' => $n['lost'] ?? 0, 'reasons' => $reasons->values()];
    }

    /** @return list<array{0: string|int, 1: string}> la clé et le nom de chaque ligne où il compte */
    private static function belongs(string $by, TripFile|TravelRequest $x): array
    {
        $trip = $x instanceof TripFile;

        return match ($by) {
            'destination' => [self::named(Places::country($trip ? $x->circuit : $x->destination), 'À préciser')],
            'country' => [self::named(self::home($x->contact->country), 'Non renseigné')],
            'source' => [self::named((ContactSource::tryFrom(($trip ? $x->travelRequest?->source ?? $x->contact->source : $x->source) ?? '') ?? ContactSource::Other)->label(), '')],
            'apporteur' => [$x->apporteur ? [$x->apporteur->id, $x->apporteur->name] : [0, 'Sans apporteur']],
            // Une même agence peut avoir envoyé le client et organiser le voyage : elle compte une fois.
            'partner' => $x->partners->unique('id')->map(fn ($p) => [$p->id, $p->name])->values()->all() ?: [[0, 'Sans agence']],
        };
    }

    private static function named(?string $name, string $none): array
    {
        return [$name ?? $none, $name ?? $none];
    }

    /** Un pays écrit autrement (« UK », « Morocco ») rejoint le sien ; un pays inconnu garde ce qui a été écrit. */
    private static function home(?string $country): ?string
    {
        $known = Places::country($country);

        return $known === Places::UNKNOWN ? trim($country) : $known;
    }

    /**
     * @param  list<string>  $by
     * @param  Collection<int, TravelRequest>  $requests  ceux de `tally`
     * @param  Collection<int, TripFile>|null  $trips  ceux de `tripTally`
     */
    private function groups(array $by, Collection $requests, ?Collection $trips): array
    {
        $all = array_fill_keys($by, []);
        $add = function (string $b, TripFile|TravelRequest $x, array $with) use (&$all, $trips) {
            $rows = &$all[$b];
            foreach (self::belongs($b, $x) as [$key, $label]) {
                $rows[$key] ??= ['key' => (string) $key, 'label' => $label, 'requests' => 0, 'won' => 0] + ($trips ? ['trips' => 0, 'cents' => 0] : []);
                foreach ($with as $field => $n) {
                    $rows[$key][$field] += $n;
                }
            }
        };
        foreach ($requests as $r) {
            foreach ($by as $b) {
                $add($b, $r, ['requests' => (int) $r->n, 'won' => $r->stage === RequestStage::Won ? (int) $r->n : 0]);
            }
        }
        foreach ($trips ?? [] as $f) {
            foreach ($by as $b) {
                $add($b, $f, ['trips' => (int) $f->n, 'cents' => (int) $f->cents]);
            }
        }

        return array_map(fn (array $rows) => self::ranked(collect($rows)), $all);
    }

    private static function ranked(Collection $rows): array
    {
        return $rows->sortBy([fn ($a, $b) => ($b['cents'] ?? 0) <=> ($a['cents'] ?? 0), fn ($a, $b) => $b['requests'] <=> $a['requests'], fn ($a, $b) => Contact::searchable($a['label']) <=> Contact::searchable($b['label'])])->values()->all();
    }

    /** @return Collection<int, array{day: string, cents: int}> l'argent entré, et rendu en négatif */
    private static function cash(Carbon $from, Carbon $to): Collection
    {
        // whereDate : ces colonnes sont des jours, sans heure.
        $in = TripPayment::query()->whereDate('received_on', '>=', $from)->whereDate('received_on', '<=', $to)->toBase()->get(['received_on', 'amount_cents'])
            ->map(fn ($p) => ['day' => substr($p->received_on, 0, 10), 'cents' => (int) $p->amount_cents]);
        $out = self::refunds($from, $to)->get(['refunded_on', 'refund_cents'])->map(fn (TripFile $f) => ['day' => $f->refunded_on->toDateString(), 'cents' => -$f->refund_cents])->toBase();

        return $in->concat($out);
    }

    private static function refunds(Carbon $from, Carbon $to): Builder
    {
        return TripFile::query()->where('refund_cents', '>', 0)->whereDate('refunded_on', '>=', $from)->whereDate('refunded_on', '<=', $to);
    }

    /** @return list<array{month: string, sold_cents: int, received_cents: int, inside: bool}> */
    private function months(): array
    {
        [$least, $most] = self::MONTHS;
        $last = $this->end->copy()->startOfMonth();
        $asked = (int) round($this->start->copy()->startOfMonth()->diffInMonths($last)) + 1;
        $first = $last->copy()->subMonthsNoOverflow(min($most, max($least, $asked)) - 1);
        $sold = TripFile::query()->sold()->whereBetween('created_at', [$first, $last->copy()->endOfMonth()])->toBase()->get(['created_at', 'total_cents'])
            ->groupBy(fn ($f) => substr($f->created_at, 0, 7))->map->sum('total_cents');
        $cash = self::cash($first, $last->copy()->endOfMonth())->groupBy(fn ($c) => substr($c['day'], 0, 7))->map->sum('cents');

        $out = [];
        for ($m = $first->copy(); $m <= $last; $m->addMonthNoOverflow()) {
            $k = $m->format('Y-m');
            $out[] = ['month' => $k, 'sold_cents' => (int) ($sold[$k] ?? 0), 'received_cents' => (int) ($cash[$k] ?? 0), 'inside' => $k >= $this->start->format('Y-m')];
        }

        return $out;
    }

    /** Ce que les clients doivent aujourd'hui, quelle que soit la période : le plus urgent d'abord. */
    private static function owed(): array
    {
        $lines = TripFile::query()->owing()
            ->with(['contact', 'quote:id,sent_at'])->get()->map(function (TripFile $f) {
                $plan = $f->schedule();
                $deposit = $f->paid_cents < $plan['deposit_cents'];
                $due = $f->isPast() ? $f->return_on->toDateString() : $plan['balance_due_on'];

                return [
                    'id' => $f->id, 'client' => $f->contact->fullName(), 'destination' => $f->circuit, 'amount_cents' => $f->balanceCents(),
                    'due_on' => $due, 'late' => $due !== null && $due < today()->toDateString(),
                    'waits_for' => match (true) {
                        ! $deposit => 'balance', $plan['balance_cents'] === 0 => 'all', default => 'deposit',
                    },
                ];
            })->sortBy([['late', 'desc'], fn ($a, $b) => ($a['due_on'] ?? '9999') <=> ($b['due_on'] ?? '9999')])->values();

        return ['cents' => $lines->sum('amount_cents'), 'late_cents' => $lines->where('late', true)->sum('amount_cents'), 'lines' => $lines];
    }

    // L'export.

    private const SHEETS = ['ventes' => 'Ventes', 'paiements' => 'Paiements reçus', 'commissions' => 'Commissions', 'demandes' => 'Demandes'];

    /** @return list<string> */
    public static function sheetsFor(User $user): array
    {
        return $user->isAdmin() ? array_keys(self::SHEETS) : ['demandes'];
    }

    /** Combien de lignes chaque feuille aurait : ce que la fenêtre d'export annonce. */
    private function exports(): array
    {
        return array_map(fn (string $k) => ['key' => $k, 'name' => self::SHEETS[$k], 'count' => match ($k) {
            'ventes' => $this->trips()->count(),
            'paiements' => TripPayment::query()->whereDate('received_on', '>=', $this->from)->whereDate('received_on', '<=', $this->to)->count() + self::refunds($this->from, $this->to)->count(),
            'commissions' => count($this->commissions()),
            'demandes' => $this->requests()->count(),
        }], self::sheetsFor($this->user));
    }

    /** @return array{key: string, name: string, columns: list<array{0: string, 1: string}>, rows: list<list<mixed>>} */
    public function sheet(string $key): array
    {
        [$columns, $rows] = match ($key) {
            'ventes' => $this->salesSheet(),
            'paiements' => $this->paymentsSheet(),
            'commissions' => [[['Apporteur', 'text'], ['Dossier', 'text'], ['Client', 'text'], ['Vendu le', 'date'], ['Prix du voyage', 'money'], ['Taux %', 'number'], ['Commission', 'money'], ['Déjà versé', 'money'], ['Reste', 'money'], ['État', 'text']], $this->commissions()],
            'demandes' => $this->requestsSheet(),
        };

        return ['key' => $key, 'name' => self::SHEETS[$key], 'columns' => $columns, 'rows' => $rows];
    }

    private function salesSheet(): array
    {
        $agency = fn (TripFile $f, string $role) => $f->partners->where('pivot.role', $role)->pluck('name')->implode(', ');
        $rows = $this->trips()->with(['contact', 'travelRequest:id,source', 'apporteur:id,name', 'partners'])->withCount('travelers')->oldest()->oldest('id')->lazy(self::CHUNK)->map(fn (TripFile $f) => [
            $f->reference, $f->created_at->toDateString(), $f->contact->fullName(), $f->contact->country, $f->circuit, Places::country($f->circuit),
            $f->departure_on?->toDateString(), $f->return_on?->toDateString(), $f->travelers_count, $f->total_cents, $f->payment_unknown ? null : $f->paid_cents,
            $f->payment_unknown ? null : ($f->status === TripFileStatus::Cancelled ? 0 : $f->balanceCents()), $f->status->label(), $f->isSold() ? 'Oui' : 'Non',
            self::belongs('source', $f)[0][1], $f->apporteur?->name, $agency($f, 'organise'), $agency($f, 'envoie'),
        ]);

        return [[
            ['Dossier', 'text'], ['Créé le', 'date'], ['Client', 'text'], ['Pays du client', 'text'], ['Voyage', 'text'], ['Destination', 'text'],
            ['Départ', 'date'], ['Retour', 'date'], ['Voyageurs', 'number'], ['Prix', 'money'], ['Payé', 'money'], ['Reste à payer', 'money'], ['État', 'text'],
            ['Compté dans Vendu', 'text'], ['Source', 'text'], ['Apporteur', 'text'], ['Agence qui organise', 'text'], ['Agence qui a envoyé le client', 'text'],
        ], $rows->all()];
    }

    /** La somme de la colonne « Montant » est l'« Encaissé » de la page : les remboursements y sont en négatif. */
    private function paymentsSheet(): array
    {
        $in = TripPayment::query()->whereDate('received_on', '>=', $this->from)->whereDate('received_on', '<=', $this->to)->with('tripFile.contact')->lazyById(self::CHUNK)
            ->map(fn (TripPayment $p) => [$p->received_on->toDateString(), $p->tripFile->contact->fullName(), $p->tripFile->reference, 'Paiement', $p->amount_cents, self::METHODS[$p->method] ?? $p->method, $p->note])->collect();
        $out = self::refunds($this->from, $this->to)->with('contact')->get()
            ->map(fn (TripFile $f) => [$f->refunded_on->toDateString(), $f->contact->fullName(), $f->reference, 'Remboursement', -$f->refund_cents, null, null])->toBase();

        return [[['Date', 'date'], ['Client', 'text'], ['Dossier', 'text'], ['Type', 'text'], ['Montant', 'money'], ['Moyen de paiement', 'text'], ['Note', 'text']], $in->concat($out)->sortBy(0)->values()->all()];
    }

    /** Les voyages vendus dans la période, et ceux annulés ou réattribués après un versement : ce qui est à déduire en fait partie. */
    private function commissions(): array
    {
        $files = $this->trips()->where(fn ($q) => $q->whereNotNull('apporteur_id')->orWhereHas('commissionLines'))
            ->with(['contact', 'apporteur:id,name', 'commissionLines.payout'])->oldest()->oldest('id')->lazy(self::CHUNK);
        $names = Apporteur::query()->pluck('name', 'id');
        $rows = [];
        foreach ($files as $f) {
            $paid = $f->commissionLines->groupBy(fn (CommissionPayoutLine $l) => $l->payout->apporteur_id)->map(fn ($g) => (int) $g->sum('amount_cents'));
            foreach ($paid->keys()->push($f->apporteur_id)->filter()->unique() as $id) {
                $earned = $f->apporteur_id === $id && $f->isSold() ? $f->commissionCents() : 0;
                $already = $paid[$id] ?? 0;
                if ($earned === 0 && $already === 0) {
                    continue;
                }
                $rows[] = [$names[$id] ?? '', $f->reference, $f->contact->fullName(), $f->created_at->toDateString(), $f->total_cents, ($f->commission_rate_bp ?? 0) / 100, $earned, $already, $earned - $already,
                    match (true) {
                        $earned < $already => 'À déduire', $earned === $already => 'Versée', $f->paid_cents >= $f->total_cents => 'À verser', default => 'À venir',
                    }];
            }
        }

        return $rows;
    }

    private function requestsSheet(): array
    {
        $admin = $this->user->isAdmin();
        $rows = $this->requests()->with(['contact', 'apporteur:id,name'])->oldest()->oldest('id')->lazy(self::CHUNK)->map(fn (TravelRequest $r) => array_merge([
            $r->created_at->toDateString(), $r->contact->fullName(), $r->contact->country, $r->destination, Places::country($r->destination), $r->desired_start?->toDateString(), $r->travelers_count,
            self::belongs('source', $r)[0][1], $r->stage->label(), $r->lost_reason,
        ], $admin ? [$r->apporteur?->name] : []));

        return [array_merge([
            ['Reçue le', 'date'], ['Client', 'text'], ['Pays du client', 'text'], ['Voyage demandé', 'text'], ['Destination', 'text'], ['Départ souhaité', 'date'], ['Voyageurs', 'number'],
            ['Source', 'text'], ['Étape', 'text'], ['Motif de perte', 'text'],
        ], $admin ? [['Apporteur', 'text']] : []), $rows->all()];
    }
}
