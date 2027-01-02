<?php

namespace App\Models;

use App\Enums\Role;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

#[Fillable(['name', 'email', 'password', 'role', 'active'])]
#[Hidden(['password', 'remember_token', 'access_token', 'two_factor_secret', 'two_factor_pending', 'recovery_codes', 'tours'])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /** Durée d'un lien qui permet de choisir son mot de passe. */
    public const ACCESS_DAYS = 7;

    protected $attributes = [
        'role' => 'apporteur',
        'active' => true,
    ];

    /** Active, et le code arrive par email plutôt que dans une application. */
    public function codeByEmail(): bool
    {
        return $this->two_factor_at !== null && $this->two_factor_method === 'email';
    }

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'last_login_at' => 'datetime',
            'access_expires_at' => 'datetime',
            'password' => 'hashed',
            'role' => Role::class,
            'active' => 'boolean',
            'email_choices' => 'array',
            'two_factor_secret' => 'encrypted',
            'two_factor_pending' => 'encrypted',
            'two_factor_at' => 'datetime',
            'two_factor_due_at' => 'datetime',
            'recovery_codes' => 'array',
            'tours' => 'array',
        ];
    }

    public function apporteur(): HasOne
    {
        return $this->hasOne(Apporteur::class);
    }

    /** Où en est l'accès : invité, lien périmé, déjà connecté, ou compte jamais utilisé. */
    public function accessState(): string
    {
        return match (true) {
            $this->last_login_at !== null => 'used',
            $this->access_token === null => 'never',
            $this->access_expires_at?->isPast() ?? true => 'expired',
            default => 'invited',
        };
    }

    public function isAdmin(): bool
    {
        return $this->role->isAdmin();
    }
}
