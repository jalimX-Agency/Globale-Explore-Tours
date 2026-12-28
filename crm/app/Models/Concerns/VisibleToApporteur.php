<?php

namespace App\Models\Concerns;

use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

/**
 * Règle serveur du cahier des charges 3.3 : un apporteur ne voit que les fiches
 * qui lui sont attribuées ; la direction et l'admin technique voient tout.
 */
trait VisibleToApporteur
{
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        if ($user->role->isAdmin()) {
            return $query;
        }

        return $query->where($this->getTable().'.apporteur_id', $user->apporteur?->id ?? 0);
    }

    /** Pour un administrateur : seulement ce qu'une personne a apporté. */
    public function scopeBroughtBy(Builder $query, User $user, mixed $apporteur): Builder
    {
        return $user->isAdmin() && ctype_digit((string) $apporteur) ? $query->where($this->getTable().'.apporteur_id', (int) $apporteur) : $query;
    }
}
