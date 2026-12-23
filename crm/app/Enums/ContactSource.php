<?php

namespace App\Enums;

enum ContactSource: string
{
    case Site = 'site';
    case Email = 'email';
    case WhatsApp = 'whatsapp';
    case Phone = 'telephone';
    case Apporteur = 'apporteur';
    case Referral = 'recommandation';
    case Other = 'autre';

    /** Par où une demande saisie par l'équipe est arrivée. « site » est réservé à ce que le client a envoyé lui-même. */
    public static function typed(): array
    {
        return array_column(array_filter(self::cases(), fn (self $s) => $s !== self::Site), 'value');
    }
}
