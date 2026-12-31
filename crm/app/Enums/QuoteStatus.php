<?php

namespace App\Enums;

enum QuoteStatus: string
{
    case Draft = 'brouillon';
    case Sent = 'envoye';
    case Accepted = 'accepte';
    case Refused = 'refuse';
    case Expired = 'expire';

    public function label(): string
    {
        return match ($this) {
            self::Draft => 'Brouillon',
            self::Sent => 'Envoyé',
            self::Accepted => 'Accepté',
            self::Refused => 'Refusé',
            self::Expired => 'Expiré',
        };
    }
}
