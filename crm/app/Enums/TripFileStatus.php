<?php

namespace App\Enums;

enum TripFileStatus: string
{
    case Pending = 'en_attente';
    case Confirmed = 'confirme';
    case Paid = 'solde';
    case Finished = 'termine';
    case Cancelled = 'annule';

    public function label(): string
    {
        return match ($this) {
            self::Pending => 'En attente',
            self::Confirmed => 'Confirmé',
            self::Paid => 'Soldé',
            self::Finished => 'Terminé',
            self::Cancelled => 'Annulé',
        };
    }
}
