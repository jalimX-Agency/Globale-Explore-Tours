<?php

use App\Http\Middleware\ClosedDuringReturn;
use App\Http\Middleware\EnsureCrmUserActive;
use App\Http\Middleware\SignalAlerts;
use App\Http\Middleware\VerifyIntakeKey;
use App\Services\Alerts;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->prependToGroup('api', SignalAlerts::class);
        $middleware->alias(['crm.active' => EnsureCrmUserActive::class, 'intake.key' => VerifyIntakeKey::class, 'crm.open' => ClosedDuringReturn::class]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->report(function (Throwable $e) {
            Alerts::error($e); // l'erreur s'écrit aussi dans les journaux du serveur, comme d'habitude
        });
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
