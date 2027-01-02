<?php

namespace App\Services;

use App\Models\ActivityLog;
use App\Models\LoginTicket;
use App\Models\TrustedDevice;
use App\Models\User;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

/** La double vérification par email : un code pour une connexion, valable quelques minutes et une seule fois. */
final class EmailCode
{
    public const MINUTES = 10;

    /** Avant de pouvoir en demander un autre. */
    public const PAUSE = 45;

    private const PER_HOUR = 10;

    /**
     * Le seul endroit d'où le code sort en clair : pour l'email, demandé par le site avec la clé partagée. Un nouveau code remplace l'ancien.
     *
     * @return array{email: string, name: string, code: string, minutes: int}
     */
    public static function issue(LoginTicket $ticket): array
    {
        $user = $ticket->user;
        // Qui a choisi l'application ne la contourne pas par sa boîte email.
        abort_if($ticket->step === 'code' && ! $user->codeByEmail(), 422, 'Ce compte utilise une application de codes.');
        $wait = $ticket->email_code_sent_at ? (int) ceil(now()->diffInSeconds($ticket->email_code_sent_at->copy()->addSeconds(self::PAUSE))) : 0;
        abort_if($wait > 0, 429, "Un code vient de partir. Attendez $wait s avant d'en demander un autre.");
        $key = 'email-code:'.$user->id;
        abort_if(RateLimiter::tooManyAttempts($key, self::PER_HOUR), 429, 'Trop de codes demandés. Réessayez dans '.max(1, (int) ceil(RateLimiter::availableIn($key) / 60)).' min.');
        RateLimiter::hit($key, 3600);

        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $until = now()->addMinutes(self::MINUTES);
        $ticket->forceFill(['email_code' => self::print($ticket, $code), 'email_code_sent_at' => now(), 'expires_at' => $ticket->expires_at->max($until)])->save();

        return ['email' => $user->email, 'name' => $user->name, 'code' => $code, 'minutes' => self::MINUTES];
    }

    public static function matches(LoginTicket $ticket, string $typed): bool
    {
        return $ticket->email_code !== null
            && $ticket->email_code_sent_at->copy()->addMinutes(self::MINUTES)->isFuture()
            && hash_equals($ticket->email_code, self::print($ticket, preg_replace('/\s+/', '', $typed)));
    }

    /** Le code reçu prouve que la boîte marche : l'email devient sa façon de confirmer, à la place de l'application. */
    public static function choose(User $user): void
    {
        $user->forceFill(['two_factor_method' => 'email', 'two_factor_at' => now(), 'two_factor_secret' => null, 'two_factor_pending' => null, 'two_factor_step' => null, 'recovery_codes' => null, 'two_factor_due_at' => null])->save();
        TrustedDevice::query()->where('user_id', $user->id)->delete();
        ActivityLog::record('user.two_factor_email', $user);
    }

    /** « l•••@exemple.fr » : assez pour reconnaître sa boîte, avant d'être entré. */
    public static function masked(User $user): string
    {
        return Str::substr($user->email, 0, 1).'•••@'.Str::after($user->email, '@');
    }

    /** Six chiffres se retrouvent vite à partir d'une simple empreinte : celle-ci demande aussi la clé de l'application. */
    private static function print(LoginTicket $ticket, string $code): string
    {
        return hash_hmac('sha256', $ticket->token.':'.$code, (string) config('app.key'));
    }
}
