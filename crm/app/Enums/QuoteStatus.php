<?php

namespace App\Enums;

enum QuoteStatus: string
{
    case Draft = 'brouillon';
    case Sent = 'envoye';
    case Accepted = 'accepte';
    case Refused = 'refuse';
    case Expired = 'expire';
}
