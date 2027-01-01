<?php

namespace App\Models;

use App\Services\Alerts;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/** Journal en écriture seule (6.11) : aucune mise à jour ni suppression, sauf les deux règles écrites plus bas. */
class ActivityLog extends Model
{
    public const UPDATED_AT = null;

    /** Au-delà, le journal n'a plus à dire qui a fait quoi. */
    public const MONTHS = 12;

    /** Ce qui reste d'une fiche effacée : des montants, des dates et des numéros, jamais une personne. */
    private const NOT_PERSONAL = [
        'reference', 'version', 'total_cents', 'stage', 'status', 'amount_cents', 'refund_cents', 'received_on', 'method', 'payment_id',
        'count', 'type', 'role', 'by', 'apporteur_id', 'without_quote', 'private', 'departure_on', 'return_on', 'why', 'until',
    ];

    protected $fillable = ['user_id', 'action', 'subject_type', 'subject_id', 'before', 'after', 'ip'];

    protected function casts(): array
    {
        return ['before' => 'array', 'after' => 'array'];
    }

    protected static function booted(): void
    {
        static::created(fn (self $log) => Alerts::watch($log));
        static::updating(fn () => throw new \DomainException('Le journal est non modifiable.'));
        static::deleting(fn () => throw new \DomainException('Le journal est non modifiable.'));
    }

    public static function record(string $action, ?Model $subject = null, ?array $before = null, ?array $after = null): self
    {
        return static::create([
            'user_id' => auth()->id(),
            'action' => $action,
            'subject_type' => $subject?->getMorphClass(),
            'subject_id' => $subject?->getKey(),
            'before' => $before,
            'after' => $after,
            'ip' => self::visitorIp(),
        ]);
    }

    /** L'adresse de la personne, que le site transmet avec sa clé : sinon ce serait toujours celle du serveur du site. */
    public static function visitorIp(): ?string
    {
        $request = request();
        $key = (string) config('services.intake.key');
        $said = $request?->header('X-Visitor-Ip');
        if (strlen($key) >= 32 && hash_equals($key, (string) $request?->header('X-Intake-Key')) && filter_var($said, FILTER_VALIDATE_IP)) {
            return $said;
        }

        return $request?->ip();
    }

    /** L'administrateur technique voit les chiffres de l'agence, et chaque consultation est notée. Une page rouverte dans l'heure n'en est pas une autre. */
    public static function consulted(User $user, string $what, ?Model $subject = null): void
    {
        if (! $user->role->isTechnical()) {
            return;
        }
        $again = static::query()->where('action', 'figures.viewed')->where('user_id', $user->id)->where('created_at', '>', now()->subHour())->get()
            ->contains(fn (self $l) => ($l->after['what'] ?? null) === $what && $l->subject_id === $subject?->getKey());
        if (! $again) {
            self::record('figures.viewed', $subject, null, ['what' => $what]);
        }
    }

    /**
     * Une fiche effacée l'est aussi du journal : la ligne reste, les noms, coordonnées et notes qu'elle portait partent.
     *
     * @param  class-string<Model>  $model
     */
    public static function forget(string $model, iterable $ids): void
    {
        // Le nom d'un devis est son numéro.
        $keep = array_flip([...self::NOT_PERSONAL, ...($model === Quote::class ? ['name'] : [])]);
        $lines = static::query()->where('subject_type', (new $model)->getMorphClass())->whereIn('subject_id', collect($ids))
            ->where(fn ($q) => $q->whereNotNull('before')->orWhereNotNull('after'));
        foreach ($lines->lazyById(200) as $l) {
            $clean = fn (?array $v) => $v === null ? null : (array_intersect_key($v, $keep) ?: null);
            [$before, $after] = [$clean($l->before), $clean($l->after)];
            if ($before !== $l->before || $after !== $l->after) {
                DB::table('activity_logs')->where('id', $l->id)->update(['before' => $before ? json_encode($before) : null, 'after' => $after ? json_encode($after) : null]);
            }
        }
    }

    /**
     * Chaque matin : les fiches effacées avant que cette règle existe, puis les lignes de plus de 12 mois.
     * Celles qui racontent un client ou un dossier toujours là restent dans son historique, sans l'adresse IP
     * ni les anciennes coordonnées ; la page Journal ne les montre plus.
     */
    public static function tidy(): void
    {
        $old = fn () => DB::table('activity_logs')->where('created_at', '<', now()->subMonths(self::MONTHS));
        $told = [];
        foreach ([Contact::class, TravelRequest::class, Quote::class, TripFile::class] as $model) {
            $m = new $model;
            $gone = DB::table('activity_logs')->where('subject_type', $m->getMorphClass())
                ->whereNotExists(fn ($q) => $q->from($m->getTable())->whereColumn($m->getTable().'.id', 'activity_logs.subject_id'))
                ->distinct()->pluck('subject_id');
            foreach ($gone->chunk(500) as $ids) {
                self::forget($model, $ids);
            }
            $told[] = $m;
        }

        $old()->whereIn('action', ['contact.updated', 'request.updated'])->update(['before' => null, 'after' => null]);
        $old()->where(function ($q) use ($told) {
            $q->whereNull('subject_type')->orWhereNotIn('subject_type', array_map(fn ($m) => $m->getMorphClass(), $told))
                ->orWhereIn('action', ['traveler.passport_viewed', 'document.passport_viewed', 'traveler.updated']);
            foreach ($told as $m) {
                $q->orWhere(fn ($w) => $w->where('subject_type', $m->getMorphClass())
                    ->whereNotExists(fn ($x) => $x->from($m->getTable())->whereColumn($m->getTable().'.id', 'activity_logs.subject_id')));
            }
        })->delete();
        $old()->whereNotNull('ip')->update(['ip' => null]);
    }
}
