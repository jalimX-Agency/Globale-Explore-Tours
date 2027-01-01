<?php

namespace App\Services;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Alert;
use App\Models\User;
use Illuminate\Support\Str;
use Throwable;

/**
 * Les emails d'alerte : une erreur qui se répète (11) et les actions sensibles en série (10.1). Le CRM n'envoie rien
 * lui-même : il pose un en-tête sur sa réponse, et le site vient chercher l'alerte puis l'envoie (src/lib/crm-alerts.ts).
 */
final class Alerts
{
    /** La même erreur, autant de fois dans la journée. */
    public const ERRORS = 3;

    /** Dans la même heure, par la même personne. */
    public const PASSPORTS = 10;

    public const DELETIONS = 5;

    public const COPIES = 5;

    /** Lignes sorties en une fois. */
    public const EXPORTED = 500;

    private const KEPT_DAYS = 30;

    private const WATCHED = [
        'traveler.passport_viewed' => 'passports', 'document.passport_viewed' => 'passports',
        'contact.deleted' => 'deletions', 'contact.erased' => 'deletions', 'contact.anonymized' => 'deletions', 'trip.deleted' => 'deletions',
        'contact.exported' => 'copies',
        'report.exported' => 'export', 'newsletter.exported' => 'export', 'journal.exported' => 'export', 'backup.downloaded' => 'backup',
    ];

    /** Ce que la réponse en cours doit dire au site : « 1 », une alerte attend ; « base », la base ne répond plus. */
    public static ?string $signal = null;

    /** Jamais le message de l'erreur : il peut contenir le nom ou l'email d'un client. */
    public static function error(Throwable $e): void
    {
        $base = base_path().DIRECTORY_SEPARATOR;
        $app = $base.'app'.DIRECTORY_SEPARATOR;
        $at = collect([['file' => $e->getFile(), 'line' => $e->getLine()], ...$e->getTrace()])->first(fn ($f) => str_starts_with($f['file'] ?? '', $app))
            ?? ['file' => $e->getFile(), 'line' => $e->getLine()];
        $where = str_replace('\\', '/', Str::after($at['file'], $base)).':'.($at['line'] ?? 0);
        $what = class_basename($e);
        try {
            $alert = Alert::firstOrCreate(['key' => 'erreur:'.md5($what.$where).':'.today()->toDateString()],
                ['kind' => 'error', 'data' => ['what' => $what, 'where' => $where, 'page' => request()?->route()?->uri()]]);
            $alert->increment('count');
            self::ready($alert, $alert->count >= self::ERRORS);
        } catch (Throwable) {
            self::$signal = 'base';
        }
    }

    /** Appelé à chaque ligne du journal : ne cherche que pour les actions de WATCHED. */
    public static function watch(ActivityLog $log): void
    {
        $kind = self::WATCHED[$log->action] ?? null;
        if (! $kind || ! $log->user_id) {
            return;
        }
        $key = "$kind:{$log->user_id}:".today()->toDateString();
        $alert = Alert::query()->where('key', $key)->first();
        if ($alert?->sent_at) {
            return; // déjà dit aujourd'hui
        }
        $recent = fn () => ActivityLog::query()->where('user_id', $log->user_id)->whereIn('action', array_keys(self::WATCHED, $kind, true))->where('created_at', '>', now()->subHour());
        [$count, $limit] = match ($kind) {
            'passports' => [$recent()->get()->unique(fn ($l) => $l->subject_id.'|'.($l->after['name'] ?? ''))->count(), self::PASSPORTS],
            'deletions' => [$recent()->count(), self::DELETIONS],
            'copies' => [$recent()->distinct()->count('subject_id'), self::COPIES],
            'export' => [(int) ($log->after['count'] ?? array_sum($log->after['rows'] ?? [])), self::EXPORTED],
            'backup' => [1, 1],
        };
        if ($count < $limit) {
            return;
        }
        $alert ??= Alert::firstOrCreate(['key' => $key], ['kind' => $kind, 'data' => ['who' => $log->user_id]]);
        $alert->forceFill(['count' => max($alert->count, $count)])->save();
        self::ready($alert, true);
    }

    private static function ready(Alert $alert, bool $enough): void
    {
        if (! $enough || $alert->sent_at) {
            return;
        }
        $alert->ready_at ?? $alert->forceFill(['ready_at' => now()])->save();
        self::$signal = '1';
    }

    /** @return list<array> ce qui attend d'être envoyé, et à qui */
    public static function waiting(): array
    {
        $alerts = Alert::query()->whereNotNull('ready_at')->whereNull('sent_at')->oldest('id')->limit(20)->get();
        if ($alerts->isEmpty()) {
            return [];
        }
        $team = User::query()->where('active', true)->whereIn('role', [Role::Direction->value, Role::TechAdmin->value])->get();
        $technical = $team->filter(fn (User $u) => $u->role === Role::TechAdmin)->whenEmpty(fn () => $team);
        $names = User::query()->whereKey($alerts->pluck('data.who')->filter())->pluck('name', 'id');

        return $alerts->map(fn (Alert $a) => [
            'key' => $a->key, 'kind' => $a->kind, 'count' => $a->count, 'at' => $a->ready_at->toIso8601String(),
            'to' => ($a->kind === 'error' ? $technical : $team)->pluck('email')->values()->all(),
            'who' => $names[$a->data['who'] ?? 0] ?? null,
        ] + array_intersect_key($a->data, array_flip(['what', 'where', 'page'])))->all();
    }

    /** @param  string[]  $keys */
    public static function sent(array $keys): void
    {
        Alert::query()->whereIn('key', $keys)->whereNotNull('ready_at')->whereNull('sent_at')->update(['sent_at' => now()]);
    }

    public static function tidy(): void
    {
        Alert::query()->where('created_at', '<', now()->subDays(self::KEPT_DAYS))->delete();
    }
}
