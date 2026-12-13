<?php

namespace App\Policies;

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
        return $user->active && $this->owns($user, $model);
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
