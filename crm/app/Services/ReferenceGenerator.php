<?php

namespace App\Services;

use App\Models\ActivityLog;
use App\Models\Quote;
use Carbon\CarbonInterface;

final class ReferenceGenerator
{
    /** GE-AAAAMMJJ-XXXX : numéro séquentiel par jour, unique, non modifiable et jamais réutilisé une fois envoyé. */
    public static function quote(?CarbonInterface $date = null): string
    {
        $date ??= now();
        $prefix = 'GE-'.$date->format('Ymd').'-';
        $erased = ActivityLog::query()->where('action', 'quote.erased')->where('created_at', '>=', $date->copy()->startOfDay())
            ->get()->pluck('after.reference')->filter(fn ($r) => str_starts_with((string) $r, $prefix))->max();
        $last = max(Quote::query()->where('reference', 'like', $prefix.'%')->max('reference'), $erased);
        $next = $last ? ((int) substr($last, -4)) + 1 : 1;

        return $prefix.str_pad((string) $next, 4, '0', STR_PAD_LEFT);
    }
}
