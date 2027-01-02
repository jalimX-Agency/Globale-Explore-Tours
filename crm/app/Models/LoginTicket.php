<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

/** Une connexion en cours : le mot de passe est bon, il manque peut-être le code. Ne sert qu'une fois. */
class LoginTicket extends Model
{
    public const MINUTES = 15;

    protected $fillable = ['user_id', 'trusted_device_id', 'token', 'step', 'expires_at'];

    protected function casts(): array
    {
        return ['expires_at' => 'datetime', 'email_code_sent_at' => 'datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return string le jeton, que la base ne garde pas */
    public static function open(User $user, string $step, ?int $device = null): string
    {
        self::query()->where('expires_at', '<', now())->delete();
        $token = Str::random(48);
        self::create(['user_id' => $user->id, 'trusted_device_id' => $device, 'token' => hash('sha256', $token), 'step' => $step, 'expires_at' => now()->addMinutes(self::MINUTES)]);

        return $token;
    }

    /** À appeler dans une transaction : deux envois simultanés du même jeton ne passent pas tous les deux. */
    public static function take(string $token, string ...$steps): ?self
    {
        $ticket = self::query()->where('token', hash('sha256', $token))->whereIn('step', $steps)->where('expires_at', '>', now())->lockForUpdate()->first();

        return $ticket?->user?->active ? $ticket : null;
    }
}
