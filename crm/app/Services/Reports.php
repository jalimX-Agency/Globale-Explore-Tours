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
        $requests = $this->requests()->with('contact:id,country')->get();
        $out = [
            'from' => $this->from->toDateString(), 'to' => $this->to->toDateString(), 'month' => $this->month,
            'requests' => self::outcome($requests),
            'exports' => $this->exports(),
        ];
        if (! $this->user->isAdmin()) {
            return $out + ['groups' => array_map(fn ($by) => $this->group($by, $requests, null), ['destination' => 'destination', 'source' => 'source', 'country' => 'country'])];
        }

        $trips = $this->trips()->sold()->with(['contact:id,country,source', 'travelRequest:id,source', 'apporteur:id,name', 'partners:id,name'])->get();
        $pending = $this->trips()->where('status', TripFileStatus::Pending)->whereKeyNot($trips->modelKeys())->get(['id', 'total_cents']);
        $before = [$this->from->copy()->subYearNoOverflow(), $this->to->copy()->subYearNoOverflow()->endOfDay()];
        $by = ['destination', 'source', 'apporteur', 'country', 'partner'];

        return $out + [
            'sold' => [
                'cents' => (int) $trips->sum('total_cents'), 'count' => $trips->count(),
                'pending_cents' => (int) $pending->sum('total_cents'), 'pending_count' => $pending->count(),
                'year_before_cents' => (int) TripFile::query()->sold()->whereBetween('created_at', $before)->sum('total_cents'),
            ],
            'received' => ['cents' => self::cash($this->from, $this->to)->sum('cents'), 'year_before_cents' => self::cash(...$before)->sum('cents')],
            'owed' => self::owed(),
            'months' => $this->months(),
            'groups' => array_combine($by, array_map(fn ($b) => $this->group($b, $requests, $trips), $by)),
        ];
    }

    /** Les voyages et les demandes derrière une ligne de « D'où viennent les ventes ». */
    public function lines(string $by, string $key): array
    {
        $is = fn ($x) => in_array($key, array_map(fn ($g) => (string) $g[0], self::belongs($by, $x)), true);
        $requests = $by === 'partner' ? collect() : $this->requests()->with(['contact', 'apporteur:id,name'])->latest()->latest('id')->get()->filter($is);
        $out = ['requests' => $requests->map(fn (TravelRequest $r) => [
            'id' => $r->id, 'contact_id' => $r->contact_id, 'client' => $r->contact->fullName(), 'destination' => $r->destination,
            'date' => $r->created_at->toDateString(), 'state' => self::state($r), 'reason' => $r->lost_reason,
        ])->values()];
        if ($this->user->isAdmin()) {
            $trips = $this->trips()->sold()->with(['contact', 'travelRequest:id,source', 'apporteur:id,name', 'partners:id,name'])->latest()->latest('id')->get();
            $out['trips'] = $trips->filter($is)->map(fn (TripFile $f) => [
                'id' => $f->id, 'client' => $f->contact->fullName(), 'destination' => $f->circuit,
                'date' => $f->created_at->toDateString(), 'total_cents' => $f->total_cents,
            ])->values();
        }

        return $out;
    }

    private function requests(): Builder
    {
        return TravelRequest::query()->visibleTo($this->user)->whereBetween('created_at', [$this->from, $this->to]);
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
        $n = $requests->countBy(fn (TravelRequest $r) => self::state($r));
        // « Trop cher » et « trop cher » sont le même motif.
        $reasons = $requests->where('stage', RequestStage::Lost)->groupBy(fn (TravelRequest $r) => mb_strtolower(trim($r->lost_reason ?? '')) ?: 'sans motif')
            ->map(fn (Collection $g, string $k) => ['label' => Str::ucfirst(trim($g->first()->lost_reason ?? '')) ?: 'Sans motif', 'count' => $g->count()])
            ->sortByDesc('count')->values();
        if ($reasons->count() > self::REASONS + 1) {
            $reasons = $reasons->take(self::REASONS)->push(['label' => 'Autres motifs', 'count' => $reasons->skip(self::REASONS)->sum('count')]);
        }

        return ['total' => $requests->count(), 'won' => $n['won'] ?? 0, 'live' => $n['live'] ?? 0, 'lost' => $n['lost'] ?? 0, 'reasons' => $reasons->values()];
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

    private function group(string $by, Collection $requests, ?Collection $trips): array
    {
        $rows = [];
        $add = function (array $keys, array $with) use (&$rows, $trips) {
            foreach ($keys as [$key, $label]) {
                $rows[$key] ??= ['key' => (string) $key, 'label' => $label, 'requests' => 0, 'won' => 0] + ($trips ? ['trips' => 0, 'cents' => 0] : []);
                foreach ($with as $field => $n) {
                    $rows[$key][$field] += $n;
                }
            }
        };
        if ($by !== 'partner') {
            $by === 'apporteur' && $requests->loadMissing('apporteur:id,name');
            $requests->each(fn (TravelRequest $r) => $add(self::belongs($by, $r), ['requests' => 1, 'won' => (int) ($r->stage === RequestStage::Won)]));
        }
        $trips?->each(fn (TripFile $f) => $add(self::belongs($by, $f), ['trips' => 1, 'cents' => $f->total_cents]));

        return collect($rows)->sortBy([fn ($a, $b) => ($b['cents'] ?? 0) <=> ($a['cents'] ?? 0), fn ($a, $b) => $b['requests'] <=> $a['requests'], fn ($a, $b) => Contact::searchable($a['label']) <=> Contact::searchable($b['label'])])->values()->all();
    }

    /** @return Collection<int, array{day: string, cents: int}> l'argent entré, et rendu en négatif */
    private static function cash(Carbon $from, Carbon $to): Collection
    {
        // whereDate : ces colonnes sont des jours, sans heure.
        $in = TripPayment::query()->whereDate('received_on', '>=', $from)->whereDate('received_on', '<=', $to)->get(['received_on', 'amount_cents'])
            ->map(fn (TripPayment $p) => ['day' => $p->received_on->toDateString(), 'cents' => $p->amount_cents])->toBase();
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
        $sold = TripFile::query()->sold()->whereBetween('created_at', [$first, $last->copy()->endOfMonth()])->get(['id', 'created_at', 'total_cents'])
            ->groupBy(fn (TripFile $f) => $f->created_at->format('Y-m'))->map->sum('total_cents');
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
        $rows = $this->trips()->with(['contact', 'travelRequest:id,source', 'apporteur:id,name', 'partners'])->withCount('travelers')->oldest()->oldest('id')->get()->map(fn (TripFile $f) => [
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
        $in = TripPayment::query()->whereDate('received_on', '>=', $this->from)->whereDate('received_on', '<=', $this->to)->with('tripFile.contact')->get()
            ->map(fn (TripPayment $p) => [$p->received_on->toDateString(), $p->tripFile->contact->fullName(), $p->tripFile->reference, 'Paiement', $p->amount_cents, self::METHODS[$p->method] ?? $p->method, $p->note])->toBase();
        $out = self::refunds($this->from, $this->to)->with('contact')->get()
            ->map(fn (TripFile $f) => [$f->refunded_on->toDateString(), $f->contact->fullName(), $f->reference, 'Remboursement', -$f->refund_cents, null, null])->toBase();

        return [[['Date', 'date'], ['Client', 'text'], ['Dossier', 'text'], ['Type', 'text'], ['Montant', 'money'], ['Moyen de paiement', 'text'], ['Note', 'text']], $in->concat($out)->sortBy(0)->values()->all()];
    }

    /** Les voyages vendus dans la période, et ceux annulés ou réattribués après un versement : ce qui est à déduire en fait partie. */
    private function commissions(): array
    {
        $files = $this->trips()->with(['contact', 'apporteur:id,name', 'commissionLines.payout'])->oldest()->oldest('id')->get();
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
        $rows = $this->requests()->with(['contact', 'apporteur:id,name'])->oldest()->oldest('id')->get()->map(fn (TravelRequest $r) => array_merge([
            $r->created_at->toDateString(), $r->contact->fullName(), $r->contact->country, $r->destination, Places::country($r->destination), $r->desired_start?->toDateString(), $r->travelers_count,
            self::belongs('source', $r)[0][1], $r->stage->label(), $r->lost_reason,
        ], $admin ? [$r->apporteur?->name] : []));

        return [array_merge([
            ['Reçue le', 'date'], ['Client', 'text'], ['Pays du client', 'text'], ['Voyage demandé', 'text'], ['Destination', 'text'], ['Départ souhaité', 'date'], ['Voyageurs', 'number'],
            ['Source', 'text'], ['Étape', 'text'], ['Motif de perte', 'text'],
        ], $admin ? [['Apporteur', 'text']] : []), $rows->all()];
    }
}
