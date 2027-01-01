<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class Task extends Model
{
    public const TODO = 'a_faire';

    public const DONE = 'terminee';

    /** Supprimée, encore rattrapable jusqu'au lendemain. */
    public const REMOVED = 'supprimee';

    /** Écrite par une personne ; les autres origines sont des rappels du CRM. */
    public const TYPED = 'manuelle';

    protected $attributes = ['status' => self::TODO, 'origin' => self::TYPED];

    protected $fillable = ['title', 'due_at', 'status', 'owner_id', 'given_by', 'given_at', 'origin', 'taskable_type', 'taskable_id'];

    protected function casts(): array
    {
        return ['due_at' => 'datetime', 'given_at' => 'datetime'];
    }

    public function taskable(): MorphTo
    {
        return $this->morphTo();
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    /** Qui l'a confiée à la personne responsable. */
    public function giver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'given_by');
    }

    public static function tidy(): void
    {
        static::query()->where('status', self::REMOVED)->where('updated_at', '<', now()->subDay())->delete();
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
