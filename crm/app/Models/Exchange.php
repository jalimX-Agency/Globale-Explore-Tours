<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class Exchange extends Model
{
    protected $fillable = ['channel', 'direction', 'occurred_at', 'subject', 'body', 'exchangeable_type', 'exchangeable_id', 'user_id'];

    protected function casts(): array
    {
        return ['occurred_at' => 'datetime'];
    }

    public function exchangeable(): MorphTo
    {
        return $this->morphTo();
    }
}
