<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Quelque chose dont il faut prévenir par email, une fois par jour et par sujet. Voir App\Services\Alerts. */
class Alert extends Model
{
    protected $fillable = ['key', 'kind', 'data', 'count', 'ready_at', 'sent_at'];

    protected function casts(): array
    {
        return ['data' => 'array', 'ready_at' => 'datetime', 'sent_at' => 'datetime'];
    }
}
