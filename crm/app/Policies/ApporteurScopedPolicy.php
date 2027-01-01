<?php

namespace App\Policies;

use App\Models\Contact;
use App\Models\Quote;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;

/**
 * Règles communes (matrice des droits 3.2 / 3.3) :
 *  - administrateurs : tout ;
 *  - apporteur : voir/modifier ses propres fiches, jamais supprimer.
 */
abstract class ApporteurScopedPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->active;
    }

    public function create(User $user): bool
    {
        return $user->active;
    }

    public function view(User $user, Model $model): bool
    {
        return $user->active && $this->owns($user, $model);
    }

    public function update(User $user, Model $model): bool
    {
        // Un client anonymisé l'est pour toujours : plus rien ne s'écrit sur lui, ni sur ses voyages.
        return $user->active && $this->owns($user, $model) && self::client($model)?->anonymized_at === null;
    }

    private static function client(Model $model): ?Contact
    {
        return match (true) {
            $model instanceof Contact => $model,
            $model instanceof Quote => $model->travelRequest?->contact,
            $model instanceof TripFile, $model instanceof TravelRequest => $model->contact,
            default => null,
        };
    }

    public function delete(User $user, Model $model): bool
    {
        return $user->active && $user->isAdmin();
    }

    protected function owns(User $user, Model $model): bool
    {
        if ($user->isAdmin()) {
            return true;
        }

        return $this->apporteurIdOf($model) !== null
            && $this->apporteurIdOf($model) === $user->apporteur?->id;
    }

    protected function apporteurIdOf(Model $model): ?int
    {
        return $model->apporteur_id;
    }
}
