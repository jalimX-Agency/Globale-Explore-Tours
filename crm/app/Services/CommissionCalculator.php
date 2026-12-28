<?php

namespace App\Services;

use App\Models\Apporteur;

final class CommissionCalculator
{
    /**
     * Décision n°1 : commission = taux × prix de vente du dossier (10 % par défaut).
     * Montants en centimes, arrondi à l'entier le plus proche (jamais de flottant sur les montants).
     */
    public static function forTotal(int $totalCents, ?Apporteur $apporteur): int
    {
        return self::atRate($totalCents, $apporteur?->active ? $apporteur->commission_rate_bp : 0);
    }

    /** Taux en points de base : 1000 = 10 %. */
    public static function atRate(int $totalCents, int $rateBp): int
    {
        return $totalCents <= 0 ? 0 : intdiv($totalCents * $rateBp + 5000, 10000);
    }
}
