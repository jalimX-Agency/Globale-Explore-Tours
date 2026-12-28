<?php

namespace App\Services;

use App\Enums\TripFileStatus;
use App\Models\Apporteur;
use App\Models\CommissionPayout;
use App\Models\CommissionPayoutLine;
use App\Models\TripFile;
use Illuminate\Support\Facades\DB;

/**
 * Ce qui revient à un apporteur. Rien n'est stocké à part les versements : le reste se déduit des dossiers.
 * Une commission est due quand le client a tout payé ; un voyage annulé, ou passé à quelqu'un d'autre, n'en donne pas.
 * Ce qui a été versé en trop ressort en négatif et se déduit du versement suivant.
 */
final class Commissions
{
    /** @return array{due: list<array>, upcoming: list<array>} */
    public static function of(Apporteur $a): array
    {
        $paid = CommissionPayoutLine::query()->whereHas('payout', fn ($p) => $p->where('apporteur_id', $a->id))
            ->selectRaw('trip_file_id, sum(amount_cents) as n')->groupBy('trip_file_id')->pluck('n', 'trip_file_id')->map(fn ($n) => (int) $n);
        $files = TripFile::query()->where(fn ($q) => $q->where('apporteur_id', $a->id)->orWhereIn('id', $paid->keys()))
            ->with(['contact', 'quote', 'payments'])->orderBy('id')->get();

        $due = $upcoming = [];
        foreach ($files as $f) {
            $already = $paid[$f->id] ?? 0;
            $mine = $f->apporteur_id === $a->id;
            $cancelled = $f->status === TripFileStatus::Cancelled;
            $settled = $f->total_cents > 0 && $f->paid_cents >= $f->total_cents;
            $rest = ($mine && ! $cancelled ? $f->commissionCents() : 0) - $already;

            if (! $mine || $cancelled || $settled) {
                if ($rest !== 0) {
                    $due[] = self::line($f, $mine, $rest, match (true) {
                        ! $mine => 'moved', $cancelled => 'cancelled', $already !== 0 => 'corrected', default => 'settled',
                    });
                }
            } elseif ($rest > 0) {
                $upcoming[] = self::line($f, $mine, $rest, $f->paid_cents > 0 ? 'started' : 'unpaid');
            }
        }

        return ['due' => $due, 'upcoming' => $upcoming];
    }

    private static function line(TripFile $f, bool $mine, int $amount, string $why): array
    {
        return [
            'trip_id' => $f->id,
            'can_open' => $mine,
            'reference' => $f->reference,
            'client' => $f->contact->fullName(),
            'destination' => $f->circuit,
            'amount_cents' => $amount,
            'total_cents' => $f->total_cents,
            'rate_bp' => $f->commission_rate_bp ?? 0,
            'why' => $why,
            'date' => match ($why) {
                'settled', 'corrected' => $f->payments->max('received_on')?->toDateString(),
                'cancelled' => $f->cancelled_on?->toDateString(),
                'moved' => null,
                default => $f->schedule()['balance_due_on'],
            },
        ];
    }

    /** @return array{due_cents: int, upcoming_cents: int, paid_cents: int} */
    public static function totals(Apporteur $a, ?array $lines = null): array
    {
        $lines ??= self::of($a);

        return [
            'due_cents' => array_sum(array_column($lines['due'], 'amount_cents')),
            'upcoming_cents' => array_sum(array_column($lines['upcoming'], 'amount_cents')),
            'paid_cents' => (int) CommissionPayout::query()->where('apporteur_id', $a->id)->whereYear('paid_on', today()->year)->sum('amount_cents'),
        ];
    }

    /**
     * Note un versement pour ces voyages. `$expected` est le total que la personne a sous les yeux :
     * s'il a changé entre-temps (un paiement, une annulation, un double clic), rien n'est noté.
     */
    public static function pay(Apporteur $apporteur, array $tripIds, int $expected, array $payout): CommissionPayout
    {
        return DB::transaction(function () use ($apporteur, $tripIds, $expected, $payout) {
            $a = Apporteur::lockForUpdate()->findOrFail($apporteur->id);
            $lines = array_values(array_filter(self::of($a)['due'], fn ($l) => in_array($l['trip_id'], $tripIds, true)));
            $total = array_sum(array_column($lines, 'amount_cents'));
            if (count($lines) !== count($tripIds) || $total !== $expected) {
                throw new \DomainException('Les montants ont changé. Fermez, vérifiez la liste, puis recommencez.');
            }
            if ($total <= 0) {
                throw new \DomainException('Il n\'y a rien à verser sur cette sélection.');
            }
            $p = CommissionPayout::create($payout + ['apporteur_id' => $a->id, 'amount_cents' => $total, 'created_by' => auth()->id()]);
            $p->lines()->createMany(array_map(fn ($l) => ['trip_file_id' => $l['trip_id'], 'amount_cents' => $l['amount_cents']], $lines));

            return $p;
        });
    }
}
