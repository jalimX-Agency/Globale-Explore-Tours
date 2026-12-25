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

    /** La page dont parle la tâche, quand elle en a une. */
    public function link(): ?array
    {
        return match (true) {
            $this->taskable instanceof TripFile => ['type' => 'trip', 'id' => $this->taskable_id],
            $this->taskable instanceof Contact => ['type' => 'contact', 'id' => $this->taskable_id],
            default => null,
        };
    }
}
