<?php

namespace App\Services;

use Illuminate\Support\Carbon;

/** Dates et montants tels qu'un client les lit, dans sa langue. */
final class Wording
{
    private const MONTHS = [
        'en' => ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
        'es' => ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
    ];

    public static function date(\DateTimeInterface|string|null $day, string $language = 'fr'): ?string
    {
        if (! $day) {
            return null;
        }
        $d = Carbon::parse($day);

        return match ($language) {
            'en' => $d->day.' '.self::MONTHS['en'][$d->month - 1].' '.$d->year,
            'es' => $d->day.' de '.self::MONTHS['es'][$d->month - 1].' de '.$d->year,
            default => $d->format('d/m/Y'),
        };
    }

    public static function money(int $cents, string $language = 'fr'): string
    {
        $decimals = $cents % 100 ? 2 : 0;

        return match ($language) {
            'en' => '€'.number_format($cents / 100, $decimals, '.', ','),
            'es' => number_format($cents / 100, $decimals, ',', '.')."\u{A0}€",
            default => number_format($cents / 100, $decimals, ',', "\u{202F}")."\u{A0}€",
        };
    }

    /** « 1 jour », « 3 jours ». */
    public static function days(int $n): string
    {
        return $n.' jour'.($n > 1 ? 's' : '');
    }
}
