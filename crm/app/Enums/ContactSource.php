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
}
