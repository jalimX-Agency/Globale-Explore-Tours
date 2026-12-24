<?php

namespace App\Services;

use App\Models\ActivityLog;
use App\Models\Quote;
use App\Models\TripFile;
use Carbon\CarbonInterface;

final class ReferenceGenerator
{
    /** Devis et dossiers partagent la même suite. GE-AAAAMMJJ-XXXX : numéro séquentiel par jour, unique, non modifiable et jamais réutilisé une fois envoyé. */
    public static function next(?CarbonInterface $date = null): string
    {
        $date ??= now();
        $prefix = 'GE-'.$date->format('Ymd').'-';
        $erased = ActivityLog::query()->whereIn('action', ['quote.erased', 'trip.deleted'])->where('created_at', '>=', $date->copy()->startOfDay())
            ->get()->pluck('after.reference')->filter(fn ($r) => str_starts_with((string) $r, $prefix))->max();
        $last = max(Quote::query()->where('reference', 'like', $prefix.'%')->max('reference'),
            TripFile::query()->where('reference', 'like', $prefix.'%')->max('reference'), $erased);
        $next = $last ? ((int) substr($last, -4)) + 1 : 1;

        return $prefix.str_pad((string) $next, 4, '0', STR_PAD_LEFT);
    }
}
