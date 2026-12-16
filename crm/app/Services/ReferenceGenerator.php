<?php

namespace App\Services;

use App\Models\Quote;
use Carbon\CarbonInterface;

final class ReferenceGenerator
{
    /** GE-AAAAMMJJ-XXXX : numéro séquentiel par jour, unique et non modifiable. */
    public static function quote(?CarbonInterface $date = null): string
    {
        $date ??= now();
        $prefix = 'GE-'.$date->format('Ymd').'-';
        $last = Quote::query()->where('reference', 'like', $prefix.'%')->max('reference');
        $next = $last ? ((int) substr($last, -4)) + 1 : 1;

        return $prefix.str_pad((string) $next, 4, '0', STR_PAD_LEFT);
    }
}
