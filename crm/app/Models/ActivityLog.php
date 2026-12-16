<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Journal en écriture seule (6.11) : aucune mise à jour ni suppression. */
class ActivityLog extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['user_id', 'action', 'subject_type', 'subject_id', 'before', 'after', 'ip'];

    protected function casts(): array
    {
        return ['before' => 'array', 'after' => 'array'];
    }

    protected static function booted(): void
    {
        static::updating(fn () => throw new \DomainException('Le journal est non modifiable.'));
        static::deleting(fn () => throw new \DomainException('Le journal est non modifiable.'));
    }

    public static function record(string $action, ?Model $subject = null, ?array $before = null, ?array $after = null): self
    {
        return static::create([
            'user_id' => auth()->id(),
            'action' => $action,
            'subject_type' => $subject?->getMorphClass(),
            'subject_id' => $subject?->getKey(),
            'before' => $before,
            'after' => $after,
            'ip' => request()?->ip(),
        ]);
    }
}
