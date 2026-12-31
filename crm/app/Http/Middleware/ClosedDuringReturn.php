<?php

namespace App\Http\Middleware;

use App\Services\Backup\Backups;
use Closure;
use Illuminate\Http\Request;

/** Pendant un retour, rien n'entre : une demande du site serait effacée aussitôt. Le site la garde et la renvoie. */
class ClosedDuringReturn
{
    public function handle(Request $request, Closure $next)
    {
        abort_if(Backups::returning() !== null, 503, 'Le CRM revient à une sauvegarde. Réessayez dans quelques minutes.');

        return $next($request);
    }
}
