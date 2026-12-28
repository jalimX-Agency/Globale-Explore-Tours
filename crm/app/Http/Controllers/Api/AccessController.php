<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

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
            $user->tokens()->delete();
            ActivityLog::record('user.password', $user);

            return ['email' => $user->email];
        });
    }

    private function byToken(Request $request, bool $lock = false): User
    {
        $token = $request->validate(['token' => ['required', 'string', 'max:64']])['token'];

        return User::query()->where('access_token', hash('sha256', $token))->where('access_expires_at', '>', now())
            ->where('active', true)->when($lock, fn ($q) => $q->lockForUpdate())->firstOrFail();
    }
}
