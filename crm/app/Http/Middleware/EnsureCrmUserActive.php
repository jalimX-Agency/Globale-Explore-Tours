<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

/** Un compte désactivé perd l'accès immédiatement, même avec un jeton encore valide. */
class EnsureCrmUserActive
{
    public function handle(Request $request, Closure $next)
    {
        if (! $request->user()?->active) {
            return response()->json(['message' => 'Compte désactivé.'], 403);
        }

        return $next($request);
    }
}
