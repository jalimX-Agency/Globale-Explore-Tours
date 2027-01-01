<?php

namespace App\Models;

use Laravel\Sanctum\PersonalAccessToken as SanctumToken;

/**
 * Sanctum rewrites `last_used_at` on EVERY authenticated request — one extra database write per
 * API call. Nobody reads that value to the second, so only persist it when it is stale.
 *
 * A session ends after 8 hours without any use (3.4), not 8 hours after the login.
 */
class PersonalAccessToken extends SanctumToken
{
    public const HOURS = 8;

    public function save(array $options = []): bool
    {
        $dirty = array_keys($this->getDirty());

        if ($this->exists && $dirty === ['last_used_at']) {
            $previous = $this->getOriginal('last_used_at');
            if ($previous && now()->diffInSeconds($previous, true) < 300) {
                return true;
            }
            if ($this->expires_at) {
                $this->expires_at = now()->addHours(self::HOURS);
            }
        }

        return parent::save($options);
    }
}
