<?php

namespace App\Enums;

enum TripFileStatus: string
{
    case Pending = 'en_attente';
    case Confirmed = 'confirme';
    case Paid = 'solde';
    case Finished = 'termine';
    case Cancelled = 'annule';
}
