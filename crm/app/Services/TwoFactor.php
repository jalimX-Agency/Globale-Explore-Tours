<?php

namespace App\Services;

use App\Models\ActivityLog;
use App\Models\TrustedDevice;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

/** La double vérification : les codes d'une application (RFC 6238), et les codes de secours. */
final class TwoFactor
{
    private const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    private const PERIOD = 30;

    /** Sans 0/O, 1/I : ces codes se recopient à la main. */
    private const RECOVERY = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

    private const RECOVERY_COUNT = 8;

    public const GRACE_DAYS = 7;

    private const TRIES = 5;

    private const WAIT = 900;

    public static function newSecret(): string
    {
        return collect(range(1, 32))->map(fn () => self::ALPHABET[random_int(0, 31)])->implode('');
    }

    /** L'adresse que le QR code contient. */
    public static function uri(User $user, string $secret): string
    {
        $name = config('agency.name');

        return 'otpauth://totp/'.rawurlencode($name.':'.$user->email).'?'.http_build_query(['secret' => $secret, 'issuer' => $name], '', '&', PHP_QUERY_RFC3986);
    }

    public static function code(string $secret, int $step): string
    {
        $bits = '';
        foreach (str_split($secret) as $c) {
            $bits .= str_pad(decbin(strpos(self::ALPHABET, $c)), 5, '0', STR_PAD_LEFT);
        }
        $key = implode('', array_map(fn ($b) => chr(bindec($b)), array_filter(str_split($bits, 8), fn ($b) => strlen($b) === 8)));
        $hash = hash_hmac('sha1', pack('J', $step), $key, true);
        $at = ord($hash[19]) & 15;

        return str_pad((string) ((unpack('N', substr($hash, $at, 4))[1] & 0x7FFFFFFF) % 1000000), 6, '0', STR_PAD_LEFT);
    }

    /** Le numéro du code reconnu, à 30 secondes près de chaque côté ; null s'il est faux ou déjà utilisé. */
    private static function match(string $secret, string $code, ?int $after = null): ?int
    {
        $now = intdiv(now()->getTimestamp(), self::PERIOD);
        foreach ([$now, $now - 1, $now + 1] as $step) {
            if (($after === null || $step > $after) && hash_equals(self::code($secret, $step), $code)) {
                return $step;
            }
        }

        return null;
    }

    /** Prépare un nouveau secret. L'ancien marche jusqu'à ce qu'un code confirme celui-ci. */
    public static function prepare(User $user): array
    {
        $user->forceFill(['two_factor_pending' => $secret = self::newSecret()])->save();

        return ['secret' => $secret, 'uri' => self::uri($user, $secret)];
    }

    /** @return list<string>|null les codes de secours, montrés cette seule fois ; null si le code est faux */
    public static function confirm(User $user, string $code): ?array
    {
        $step = $user->two_factor_pending ? self::match($user->two_factor_pending, $code) : null;
        if ($step === null) {
            return null;
        }
        $user->forceFill(['two_factor_secret' => $user->two_factor_pending, 'two_factor_pending' => null, 'two_factor_method' => 'app', 'two_factor_at' => now(), 'two_factor_step' => $step, 'two_factor_due_at' => null])->save();
        TrustedDevice::query()->where('user_id', $user->id)->delete();
        ActivityLog::record('user.two_factor_on', $user);

        return self::newRecoveryCodes($user);
    }

    /** @return list<string> */
    public static function newRecoveryCodes(User $user): array
    {
        $codes = collect(range(1, self::RECOVERY_COUNT))->map(fn () => implode('-', str_split(collect(range(1, 8))->map(fn () => self::RECOVERY[random_int(0, 31)])->implode(''), 4)))->all();
        $user->forceFill(['recovery_codes' => array_map(fn ($c) => self::print($c), $codes)])->save();

        return $codes;
    }

    /** Le code de l'application, ou un code de secours qui disparaît aussitôt. */
    public static function accept(User $user, string $typed): bool
    {
        $typed = Str::upper(preg_replace('/[\s-]+/', '', $typed));
        if (preg_match('/^\d{6}$/', $typed)) {
            $step = $user->two_factor_secret ? self::match($user->two_factor_secret, $typed, $user->two_factor_step) : null;
            if ($step !== null) {
                $user->forceFill(['two_factor_step' => $step])->save();
            }

            return $step !== null;
        }
        $left = $user->recovery_codes ?? [];
        $at = array_search(self::print($typed), $left, true);
        if ($at === false) {
            return false;
        }
        unset($left[$at]);
        $user->forceFill(['recovery_codes' => array_values($left)])->save();
        ActivityLog::record('user.recovery_code_used', $user);

        return true;
    }

    /** Un téléphone perdu : à refaire dès la prochaine connexion, sans délai. */
    public static function reset(User $user): void
    {
        $user->forceFill(['two_factor_method' => null, 'two_factor_secret' => null, 'two_factor_pending' => null, 'two_factor_at' => null, 'two_factor_step' => null, 'recovery_codes' => null, 'two_factor_due_at' => now()])->save();
        self::signOut($user);
    }

    /** Ferme toutes ses sessions, et oublie les appareils qui n'avaient plus besoin du code. */
    public static function signOut(User $user): void
    {
        DB::transaction(function () use ($user) {
            $user->tokens()->delete();
            DB::table('login_tickets')->where('user_id', $user->id)->delete();
            TrustedDevice::query()->where('user_id', $user->id)->delete();
        });
    }

    /** Les autres appareils seulement : celui qui demande reste connecté. */
    public static function signOutOthers(User $user): void
    {
        $here = $user->currentAccessToken();
        TrustedDevice::query()->where('user_id', $user->id)->when($here->trusted_device_id, fn ($q, $id) => $q->whereKeyNot($id))->delete();
        DB::table('login_tickets')->where('user_id', $user->id)->delete();
        $user->tokens()->whereKeyNot($here->getKey())->delete();
    }

    /** Un essai de code ou de mot de passe : au-delà de cinq erreurs, une pause. Rend le message à montrer, ou null si c'est bon. */
    public static function attempt(string $key, \Closure $right, string $wrong): ?array
    {
        if (RateLimiter::tooManyAttempts($key, self::TRIES)) {
            return ['status' => 429, 'message' => 'Trop d\'essais. Réessayez dans '.max(1, (int) ceil(RateLimiter::availableIn($key) / 60)).' min.'];
        }
        if ($right()) {
            RateLimiter::clear($key);

            return null;
        }
        RateLimiter::hit($key, self::WAIT);

        return ['status' => 422, 'message' => $wrong];
    }

    /** Arrête la requête si ce n'est pas le mot de passe de cette personne. Demandé avant ce qui ouvre ou ferme un accès. */
    public static function confirmPassword(User $user, ?string $password): void
    {
        $no = self::attempt('password-check:'.$user->id, fn () => filled($password) && Hash::check($password, $user->password),
            filled($password) ? 'Ce n\'est pas votre mot de passe.' : 'Écrivez votre mot de passe pour confirmer.');
        if ($no) {
            abort(response()->json(['message' => $no['message'], 'errors' => ['password' => [$no['message']]]], $no['status']));
        }
    }

    private static function print(string $code): string
    {
        return hash('sha256', str_replace('-', '', $code));
    }
}
