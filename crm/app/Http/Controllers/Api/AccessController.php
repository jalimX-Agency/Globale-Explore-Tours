<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\User;
use App\Services\Access;
use App\Services\TwoFactor;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;

/** Le lien reçu par email pour choisir son mot de passe. Appelé par le site, avec la clé partagée. */
class AccessController extends Controller
{
    public function find(Request $request)
    {
        $user = $this->byToken($request);

        return ['email' => $user->email, 'name' => $user->name];
    }

    public function choose(Request $request)
    {
        $data = $request->validate(['password' => ['required', 'string', 'min:12', 'max:200', 'confirmed']], [
            'password.min' => 'Le mot de passe doit compter au moins 12 caractères.',
            'password.confirmed' => 'Les deux mots de passe ne correspondent pas.',
        ]);

        return DB::transaction(function () use ($request, $data) {
            $user = $this->byToken($request, true);
            $user->forceFill(['password' => $data['password'], 'access_token' => null, 'access_expires_at' => null])->save(); // haché par le modèle
            TwoFactor::signOut($user);
            RateLimiter::clear(AuthController::lockKey($user->email)); // la personne a prouvé que c'est elle
            ActivityLog::record('user.password', $user);

            return ['email' => $user->email];
        });
    }

    /** « Mot de passe oublié ». Le site répond toujours la même chose : il ne dit jamais si le compte existe. */
    public function forgot(Request $request)
    {
        $email = mb_strtolower($request->validate(['email' => ['required', 'string', 'max:254']])['email']);
        $user = User::query()->where('email', $email)->where('active', true)->first();
        if (! $user || ! RateLimiter::attempt('forgot:'.$user->id, 3, fn () => true, 3600)) {
            return ['invite' => null];
        }
        ActivityLog::record('user.password_forgotten', $user);

        return ['invite' => Access::link($user, true)];
    }

    private function byToken(Request $request, bool $lock = false): User
    {
        $token = $request->validate(['token' => ['required', 'string', 'max:64']])['token'];

        return User::query()->where('access_token', hash('sha256', $token))->where('access_expires_at', '>', now())
            ->where('active', true)->when($lock, fn ($q) => $q->lockForUpdate())->firstOrFail();
    }
}
