<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\LoginTicket;
use App\Models\TrustedDevice;
use App\Models\User;
use App\Services\EmailCode;
use App\Services\TwoFactor;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** « Mon profil » : sa propre double vérification et ses appareils. */
class SecurityController extends Controller
{
    public function show(Request $request)
    {
        $user = $request->user();
        $here = $user->currentAccessToken()->getKey();

        return [
            'two_factor' => [
                'on' => $user->two_factor_at !== null,
                'by' => $user->codeByEmail() ? 'email' : 'app',
                'since' => $user->two_factor_at?->toIso8601String(),
                'email' => $user->email,
                'required' => $user->isAdmin(),
                'due_at' => $user->two_factor_due_at?->toIso8601String(),
                'codes_left' => count($user->recovery_codes ?? []),
            ],
            'devices' => $user->tokens()->where('expires_at', '>', now())->get()
                ->map(fn ($t) => ['id' => $t->id, 'name' => $t->name, 'seen_at' => ($t->last_used_at ?? $t->created_at)->toIso8601String(), 'here' => $t->id === $here])
                ->sortBy([['here', 'desc'], ['seen_at', 'desc']])->values(),
        ];
    }

    /** Un nouveau téléphone. L'ancien marche jusqu'à confirm(). */
    public function prepare(Request $request)
    {
        $user = $request->user();
        if ($user->two_factor_at) {
            TwoFactor::confirmPassword($user, $request->input('password'));
        }

        return TwoFactor::prepare($user);
    }

    /** Passer au code par email. Rend un ticket : le site demande le code avec, et l'envoie. Rien ne change jusqu'à confirm(). */
    public function prepareEmail(Request $request)
    {
        $user = $request->user();
        if ($user->two_factor_at) {
            TwoFactor::confirmPassword($user, $request->input('password'));
        }

        return ['ticket' => LoginTicket::open($user, 'email'), 'to' => $user->email];
    }

    /** `ticket` : le code est celui de l'email ; sans lui, celui de l'application. */
    public function confirm(Request $request)
    {
        $data = $request->validate(['code' => ['required', 'string', 'max:20'], 'ticket' => ['nullable', 'string', 'max:64']]);
        $code = preg_replace('/\s+/', '', $data['code']);
        $user = $request->user();
        if (filled($data['ticket'] ?? null)) {
            return $this->confirmEmail($user, $data['ticket'], $code);
        }
        $codes = null;
        if ($no = TwoFactor::attempt('two-factor:'.$user->id, function () use ($user, $code, &$codes) {
            return ($codes = TwoFactor::confirm($user, $code)) !== null;
        }, 'Ce code ne marche pas.')) {
            return response()->json(['message' => $no['message']], $no['status']);
        }

        return ['codes' => $codes];
    }

    private function confirmEmail(User $user, string $token, string $code)
    {
        return DB::transaction(function () use ($user, $token, $code) {
            $ticket = LoginTicket::take($token, 'email');
            abort_unless($ticket?->user_id === $user->id, 410, 'Cela a pris trop de temps. Fermez et recommencez.');
            if ($no = TwoFactor::attempt('two-factor:'.$user->id, fn () => EmailCode::matches($ticket, $code), 'Ce code ne marche pas.')) {
                return response()->json(['message' => $no['message']], $no['status']);
            }
            EmailCode::choose($user);
            $ticket->delete();

            return ['codes' => null];
        });
    }

    /** Possible seulement pour qui elle est facultative. */
    public function disable(Request $request)
    {
        $user = $request->user();
        abort_if($user->isAdmin(), 422, 'La double vérification est obligatoire pour les administrateurs.');
        TwoFactor::confirmPassword($user, $request->input('password'));
        $user->forceFill(['two_factor_method' => null, 'two_factor_secret' => null, 'two_factor_pending' => null, 'two_factor_at' => null, 'two_factor_step' => null, 'recovery_codes' => null])->save();
        TrustedDevice::query()->where('user_id', $user->id)->delete();
        ActivityLog::record('user.two_factor_off', $user);

        return response()->noContent();
    }

    public function codes(Request $request)
    {
        $user = $request->user();
        abort_unless($user->two_factor_at !== null && ! $user->codeByEmail(), 422, 'Les codes de secours vont avec l\'application.');
        TwoFactor::confirmPassword($user, $request->input('password'));
        ActivityLog::record('user.recovery_codes', $user);

        return ['codes' => TwoFactor::newRecoveryCodes($user)];
    }

    /** Un appareil, ou tous les autres. */
    public function signOut(Request $request, ?int $device = null)
    {
        $user = $request->user();
        if ($device === null) {
            TwoFactor::signOutOthers($user);
        } elseif ($token = $user->tokens()->whereKey($device)->first()) {
            TrustedDevice::query()->whereKey($token->trusted_device_id)->delete();
            $token->delete();
        }

        return response()->noContent();
    }
}
