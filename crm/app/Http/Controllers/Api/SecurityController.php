<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\TrustedDevice;
use App\Services\TwoFactor;
use Illuminate\Http\Request;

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

    public function confirm(Request $request)
    {
        $code = preg_replace('/\s+/', '', $request->validate(['code' => ['required', 'string', 'max:20']])['code']);
        $user = $request->user();
        $codes = null;
        if ($no = TwoFactor::attempt('two-factor:'.$user->id, function () use ($user, $code, &$codes) {
            return ($codes = TwoFactor::confirm($user, $code)) !== null;
        }, 'Ce code ne marche pas.')) {
            return response()->json(['message' => $no['message']], $no['status']);
        }

        return ['codes' => $codes];
    }

    /** Possible seulement pour qui elle est facultative. */
    public function disable(Request $request)
    {
        $user = $request->user();
        abort_if($user->isAdmin(), 422, 'La double vérification est obligatoire pour les administrateurs.');
        TwoFactor::confirmPassword($user, $request->input('password'));
        $user->forceFill(['two_factor_secret' => null, 'two_factor_pending' => null, 'two_factor_at' => null, 'two_factor_step' => null, 'recovery_codes' => null])->save();
        TrustedDevice::query()->where('user_id', $user->id)->delete();
        ActivityLog::record('user.two_factor_off', $user);

        return response()->noContent();
    }

    public function codes(Request $request)
    {
        $user = $request->user();
        abort_unless($user->two_factor_at !== null, 422, 'Activez d\'abord la double vérification.');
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
