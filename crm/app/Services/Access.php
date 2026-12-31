<?php

namespace App\Services;

use App\Enums\RequestStage;
use App\Enums\TripFileStatus;
use App\Models\Task;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Support\Str;

/** Ouvrir et couper un accès, et le travail en cours de la personne qui part. */
final class Access
{
    /** Un lien demandé depuis la page de connexion. */
    private const FORGOT_MINUTES = 60;

    /**
     * Un lien pour choisir son mot de passe. Il ne sort d'ici qu'une fois, pour l'email ; la base n'en garde que l'empreinte.
     *
     * @return array{email: string, name: string, token: string, first: bool, hours: int}
     */
    public static function link(User $user, bool $forgot = false): array
    {
        $first = $user->last_login_at === null;
        $until = $forgot && ! $first ? now()->addMinutes(self::FORGOT_MINUTES) : now()->addDays(User::ACCESS_DAYS);
        $token = Str::random(48);
        $user->forceFill(['access_token' => hash('sha256', $token), 'access_expires_at' => $until])->save();

        return ['email' => $user->email, 'name' => $user->name, 'token' => $token, 'first' => $first, 'hours' => (int) round(now()->diffInHours($until))];
    }

    public static function set(User $user, bool $active): void
    {
        $user->forceFill(['active' => $active, 'access_token' => null, 'access_expires_at' => null])->save();
        $user->apporteur?->update(['active' => $active]);
        if (! $active) {
            TwoFactor::signOut($user);
        }
    }

    /** Ce que cette personne suit et qui n'est pas fini. */
    private static function work(User $user): array
    {
        return [
            'trips' => TripFile::query()->where('owner_id', $user->id)->whereNotIn('status', [TripFileStatus::Finished, TripFileStatus::Cancelled]),
            'requests' => TravelRequest::query()->where('owner_id', $user->id)->whereNotIn('stage', [RequestStage::Won, RequestStage::Lost]),
            'tasks' => Task::query()->where('owner_id', $user->id)->where('status', 'a_faire'),
        ];
    }

    /** @return array{trips: int, requests: int, tasks: int} */
    public static function workload(User $user): array
    {
        return array_map(fn ($q) => $q->count(), self::work($user));
    }

    /** @return array{trips: list<int>, requests: list<int>, tasks: list<int>} ce qui a changé de main, pour pouvoir le rendre */
    public static function handOver(User $from, User $to): array
    {
        return array_map(function ($q) use ($to) {
            $ids = $q->pluck('id')->all();
            $q->getModel()->newQuery()->whereKey($ids)->update(['owner_id' => $to->id]);

            return $ids;
        }, self::work($from));
    }

    /** L'inverse, juste après : seulement ce que la personne choisie a encore. */
    public static function giveBack(User $to, User $from, array $moved): void
    {
        foreach (['trips' => TripFile::class, 'requests' => TravelRequest::class, 'tasks' => Task::class] as $kind => $model) {
            $model::query()->whereKey($moved[$kind] ?? [])->where('owner_id', $from->id)->update(['owner_id' => $to->id]);
        }
    }
}
