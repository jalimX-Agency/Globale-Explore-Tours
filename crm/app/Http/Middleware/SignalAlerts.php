<?php

namespace App\Http\Middleware;

use App\Services\Alerts;
use Closure;
use Illuminate\Http\Request;

/** Dit au site qu'une alerte vient de naître pendant cette requête, même si elle a échoué. */
class SignalAlerts
{
    public function handle(Request $request, Closure $next)
    {
        Alerts::$signal = null;
        $response = $next($request);
        if (Alerts::$signal) {
            $response->headers->set('X-Crm-Alert', Alerts::$signal);
        }

        return $response;
    }
}
