<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class Task extends Model
{
    protected $fillable = ['title', 'due_at', 'status', 'owner_id', 'origin', 'taskable_type', 'taskable_id'];

    protected function casts(): array
    {
        return ['due_at' => 'datetime'];
    }

    public function taskable(): MorphTo
    {
        return $this->morphTo();
    }
}
