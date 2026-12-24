<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;

class AuthController extends Controller
{
    private const MAX_ATTEMPTS = 5; // verrouillage temporaire après 5 échecs (3.4)

    public function login(Request $request)
    {
        $data = $request->validate(['email' => ['required', 'email'], 'password' => ['required', 'string']]);
        $key = 'crm-login:'.mb_strtolower($data['email']).'|'.$request->ip();

        if (RateLimiter::tooManyAttempts($key, self::MAX_ATTEMPTS)) {
            return response()->json(['message' => 'Trop de tentatives. Réessayez plus tard.'], 429);
        }

        $user = User::where('email', mb_strtolower($data['email']))->first();
        if (! $user || ! $user->active || ! Hash::check($data['password'], $user->password)) {
            RateLimiter::hit($key, 900);

            return response()->json(['message' => 'Identifiants invalides.'], 401);
        }

        RateLimiter::clear($key);
        $user->forceFill(['last_login_at' => now()])->save();
        rescue(fn () => TripFile::upkeep()); // jamais une raison de refuser la connexion

        return [
            'token' => $user->createToken('next-admin', ['*'], now()->addHours(8))->plainTextToken, // session 8 h
            'user' => $this->userPayload($user),
        ];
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
        $user->tokens()->whereKeyNot($user->currentAccessToken()->getKey())->delete();
        ActivityLog::record('user.password', $user);

        return response()->noContent();
    }

    private function userPayload(User $u): array
    {
        return ['id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'role' => $u->role->value, 'is_admin' => $u->isAdmin()];
    }
}
