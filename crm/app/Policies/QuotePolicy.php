<?php

namespace App\Policies;

use Illuminate\Database\Eloquent\Model;

class QuotePolicy extends ApporteurScopedPolicy
{
    protected function apporteurIdOf(Model $model): ?int
    {
        return $model->travelRequest?->apporteur_id;
    }
}
