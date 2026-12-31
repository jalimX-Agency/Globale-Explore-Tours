<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Un appareil où le code n'est plus demandé pendant 30 jours. Le jeton lui-même reste dans son navigateur. */
class TrustedDevice extends Model
{
    public const DAYS = 30;

    protected $fillable = ['user_id', 'token', 'expires_at'];

    protected function casts(): array
    {
        return ['expires_at' => 'datetime'];
    }
}
