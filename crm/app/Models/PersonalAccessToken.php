<?php

namespace App\Models;

use Laravel\Sanctum\PersonalAccessToken as SanctumToken;

/**
 * Sanctum rewrites `last_used_at` on EVERY authenticated request — one extra database write per
 * API call. Nobody reads that value to the second, so only persist it when it is stale.
 */
class PersonalAccessToken extends SanctumToken
{
    public function save(array $options = []): bool
    {
        $dirty = array_keys($this->getDirty());

        if ($this->exists && $dirty === ['last_used_at']) {
            $previous = $this->getOriginal('last_used_at');
            if ($previous && now()->diffInSeconds($previous, true) < 300) {
                return true;
            }
        }

        return parent::save($options);
    }
}
