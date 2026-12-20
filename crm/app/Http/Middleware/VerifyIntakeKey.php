<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

/** Le site public s'identifie par une clé partagée : il n'a pas de compte CRM. */
class VerifyIntakeKey
{
    public function handle(Request $request, Closure $next)
    {
        $key = (string) config('services.intake.key');
        abort_if(strlen($key) < 32, 503, 'Réception non configurée.');
        abort_unless(hash_equals($key, (string) $request->header('X-Intake-Key')), 401, 'Clé refusée.');

        return $next($request);
    }
}
