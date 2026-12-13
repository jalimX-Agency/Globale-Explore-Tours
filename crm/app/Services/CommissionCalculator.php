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
        if ($apporteur === null || ! $apporteur->active || $totalCents <= 0) {
            return 0;
        }

        return intdiv($totalCents * $apporteur->commission_rate_bp + 5000, 10000);
    }
}
