<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Apporteur extends Model
{
    protected $attributes = [
        'commission_rate_bp' => 1000,
        'commission_base' => 'sale_price',
        'active' => true,
    ];

    protected $fillable = ['user_id', 'name', 'email', 'phone', 'commission_rate_bp', 'commission_base', 'started_on', 'active'];

    protected function casts(): array
    {
        return ['started_on' => 'date', 'active' => 'boolean'];
    }

    /** La personne dont une liste ne montre que ce qu'elle a apporté. */
    public static function chosen(User $user, mixed $id): ?array
    {
        return $user->isAdmin() && ctype_digit((string) $id) ? self::find((int) $id)?->only(['id', 'name']) : null;
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
