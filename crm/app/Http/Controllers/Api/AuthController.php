<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\LoginTicket;
use App\Models\PersonalAccessToken;
use App\Models\TripFile;
use App\Models\TrustedDevice;
use App\Models\User;
use App\Services\EmailCode;
use App\Services\TwoFactor;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

class AuthController extends Controller
{
    private const MAX_ATTEMPTS = 5; // verrouillage temporaire après 5 échecs (3.4)

    /**
     * Première étape : le mot de passe. Rend un ticket, jamais une session.
     *  - done : il ne manque rien ;
     *  - code : l'application du téléphone doit confirmer, ou un code envoyé par email (`by`) ;
     *  - setup : la double vérification est à activer, tout de suite ou d'ici quelques jours.
     */
    public function login(Request $request)
    {
        $data = $request->validate(['email' => ['required', 'email'], 'password' => ['required', 'string'], 'trusted' => ['nullable', 'string', 'max:64']]);
        $key = self::lockKey($data['email']);

        if (RateLimiter::tooManyAttempts($key, self::MAX_ATTEMPTS)) {
            return $this->locked($key);
        }

        $user = User::where('email', mb_strtolower($data['email']))->first();
        if (! $user || ! $user->active || ! Hash::check($data['password'], $user->password)) {
            RateLimiter::hit($key, 900);

            return RateLimiter::tooManyAttempts($key, self::MAX_ATTEMPTS) ? $this->locked($key)
                : response()->json(['message' => 'Identifiants invalides.', 'left' => RateLimiter::remaining($key, self::MAX_ATTEMPTS)], 401);
        }
        RateLimiter::clear($key);

        if ($user->two_factor_at) {
            $device = filled($data['trusted'] ?? null)
                ? TrustedDevice::query()->where('user_id', $user->id)->where('token', hash('sha256', $data['trusted']))->where('expires_at', '>', now())->first()
                : null;

            return $device ? $this->done($user, $device->id)
                : ['step' => 'code', 'ticket' => LoginTicket::open($user, 'code')] + ($user->codeByEmail() ? ['by' => 'email', 'to' => EmailCode::masked($user)] : []);
        }
        if (! $user->isAdmin()) {
            return $this->done($user);
        }
        if (! $user->two_factor_due_at) {
            $user->forceFill(['two_factor_due_at' => now()->addDays(TwoFactor::GRACE_DAYS)])->save();
        }

        return ['step' => 'setup', 'ticket' => LoginTicket::open($user, 'setup'), 'later' => $user->two_factor_due_at->isFuture() ? $user->two_factor_due_at->toIso8601String() : null, 'to' => EmailCode::masked($user)]
            + TwoFactor::prepare($user);
    }

    public function code(Request $request)
    {
        $data = $request->validate(['ticket' => ['required', 'string', 'max:64'], 'code' => ['required', 'string', 'max:20'], 'trust' => ['nullable', 'boolean']]);

        return $this->step($data['ticket'], 'code', function (User $user, LoginTicket $ticket) use ($data) {
            $right = fn () => $user->codeByEmail() ? EmailCode::matches($ticket, $data['code']) : TwoFactor::accept($user, $data['code']);
            if ($no = TwoFactor::attempt('two-factor:'.$user->id, $right, 'Ce code ne marche pas.')) {
                return response()->json(['message' => $no['message']], $no['status']);
            }
            if (! ($data['trust'] ?? false)) {
                return $this->done($user);
            }
            TrustedDevice::query()->where('user_id', $user->id)->where('expires_at', '<', now())->delete();
            $device = TrustedDevice::create(['user_id' => $user->id, 'token' => hash('sha256', $token = Str::random(48)), 'expires_at' => now()->addDays(TrustedDevice::DAYS)]);

            return ['trusted' => $token] + $this->done($user, $device->id);
        });
    }

    public function setup(Request $request)
    {
        $data = $request->validate(['ticket' => ['required', 'string', 'max:64'], 'code' => ['required', 'string', 'max:20'], 'by' => ['nullable', 'in:app,email']]);

        return $this->step($data['ticket'], 'setup', function (User $user, LoginTicket $ticket) use ($data) {
            if (($data['by'] ?? null) === 'email') {
                if ($no = TwoFactor::attempt('two-factor:'.$user->id, fn () => EmailCode::matches($ticket, $data['code']), 'Ce code ne marche pas.')) {
                    return response()->json(['message' => $no['message']], $no['status']);
                }
                EmailCode::choose($user);

                return $this->done($user);
            }
            $codes = null;
            if ($no = TwoFactor::attempt('two-factor:'.$user->id, function () use ($user, $data, &$codes) {
                return ($codes = TwoFactor::confirm($user, preg_replace('/\s+/', '', $data['code']))) !== null;
            }, 'Ce code ne marche pas.')) {
                return response()->json(['message' => $no['message']], $no['status']);
            }

            return ['codes' => $codes] + $this->done($user);
        });
    }

    /** « Plus tard » : seulement pendant les premiers jours. */
    public function later(Request $request)
    {
        $data = $request->validate(['ticket' => ['required', 'string', 'max:64']]);

        return $this->step($data['ticket'], 'setup', fn (User $user) => $user->two_factor_due_at?->isFuture() ? $this->done($user)
            : response()->json(['message' => 'La double vérification est maintenant obligatoire.'], 422));
    }

    /** Dernière étape : le ticket devient une session, qui finit après 8 h sans activité. */
    public function session(Request $request)
    {
        $data = $request->validate(['ticket' => ['required', 'string', 'max:64'], 'device' => ['nullable', 'string', 'max:100']]);

        return $this->step($data['ticket'], 'done', function (User $user, LoginTicket $ticket) use ($data) {
            $user->forceFill(['last_login_at' => now()])->save();
            rescue(fn () => TripFile::upkeep()); // jamais une raison de refuser la connexion
            $token = $user->createToken($data['device'] ?? 'Appareil inconnu', ['*'], now()->addHours(PersonalAccessToken::HOURS));
            $token->accessToken->forceFill(['trusted_device_id' => $ticket->trusted_device_id])->save();

            return ['token' => $token->plainTextToken, 'user' => $this->userPayload($user)];
        });
    }

    /** Le ticket ne quitte sa ligne que si l'étape réussit : un mauvais code laisse réessayer. */
    private function step(string $token, string $step, \Closure $work)
    {
        return DB::transaction(function () use ($token, $step, $work) {
            $ticket = LoginTicket::take($token, $step);
            if (! $ticket) {
                return response()->json(['message' => 'La connexion a pris trop de temps. Recommencez.'], 410);
            }
            $answer = $work($ticket->user, $ticket);
            if (is_array($answer)) {
                $ticket->delete();
            }

            return $answer;
        });
    }

    private function done(User $user, ?int $device = null): array
    {
        return ['step' => 'done', 'ticket' => LoginTicket::open($user, 'done', $device)];
    }

    /** Par email seulement : l'adresse IP vue ici est celle du site, et elle change. */
    public static function lockKey(string $email): string
    {
        return 'crm-login:'.mb_strtolower($email);
    }

    private function locked(string $key)
    {
        return response()->json(['message' => 'Trop de tentatives.', 'minutes' => max(1, (int) ceil(RateLimiter::availableIn($key) / 60))], 429);
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();

        return response()->noContent();
    }

    public function me(Request $request)
    {
        return $this->userPayload($request->user());
    }

    /** Changes the signed-in user's own password and signs out their other devices. */
    public function password(Request $request)
    {
        $data = $request->validate(
            [
                'current_password' => ['required', 'string'],
                'password' => ['required', 'string', 'min:12', 'confirmed', 'different:current_password'],
            ],
            [
                'password.min' => 'Le nouveau mot de passe doit compter au moins 12 caractères.',
                'password.confirmed' => 'Les deux nouveaux mots de passe ne correspondent pas.',
                'password.different' => "Le nouveau mot de passe doit être différent de l'actuel.",
            ],
        );

        $user = $request->user();
        if (! Hash::check($data['current_password'], $user->password)) {
            return response()->json(['message' => 'Le mot de passe actuel est incorrect.'], 422);
        }

        $user->update(['password' => $data['password']]); // hashed by the model cast
        TwoFactor::signOutOthers($user);
        ActivityLog::record('user.password', $user);

        return response()->noContent();
    }

    private function userPayload(User $u): array
    {
        return ['id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'role' => $u->role->value, 'is_admin' => $u->isAdmin()];
    }
}
