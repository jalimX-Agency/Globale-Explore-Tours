<?php

namespace App\Models;

use App\Enums\TripFileStatus;
use App\Services\DocumentStore;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\DB;

/**
 * Un fichier d'un dossier de voyage, ou de la fiche du client tant que le voyage n'est pas vendu. Il est chiffré et découpé en morceaux par DocumentStore ; cette ligne dit ce
 * qu'il est, pour qui, et si le client l'a reçu.
 */
class Document extends Model
{
    use SoftDeletes;

    /** Ce que le client reçoit. Le reste (passeports, papiers internes) ne part jamais par email. */
    public const FOR_CLIENT = ['billet', 'voucher', 'assurance', 'programme'];

    public const PASSPORT = 'passeport';

    /** Elle montre la marge : la direction seulement. */
    public const SUPPLIER_INVOICE = 'facture';

    public const TYPES = [...self::FOR_CLIENT, self::PASSPORT, 'contrat', 'preuve', self::SUPPLIER_INVOICE, 'autre'];

    /** Ce qui peut arriver avant le voyage, et attendre sur la fiche du client. */
    public const ON_RECORD = [self::PASSPORT, 'programme', 'contrat', 'preuve', 'autre'];

    /** Type du fichier, lu dans son contenu => extension. */
    public const FORMATS = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];

    public const MAX_BYTES = 15 * 1024 * 1024;

    protected $attributes = ['size' => 0, 'parts' => 0, 'client_has_old' => false];

    protected $fillable = ['uid', 'trip_file_id', 'traveler_id', 'created_by', 'type', 'name', 'mime', 'size', 'parts', 'path', 'sent_at', 'client_has_old', 'saved_at', 'contact_id'];

    protected function casts(): array
    {
        return ['sent_at' => 'datetime', 'saved_at' => 'datetime', 'client_has_old' => 'boolean', 'erase_on' => 'date'];
    }

    protected static function booted(): void
    {
        // RG14 : un passeport sans voyage ne reste pas. La date repart du jour où il revient sur la fiche.
        static::saving(function (Document $d) {
            $waits = $d->type === self::PASSPORT && $d->contact_id && ! $d->trip_file_id && $d->saved_at;
            $d->erase_on = $waits ? $d->erase_on ?? today()->addMonthsNoOverflow(TripFile::PASSPORT_MONTHS) : null;
        });
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function tripFile(): BelongsTo
    {
        return $this->belongsTo(TripFile::class);
    }

    public function traveler(): BelongsTo
    {
        return $this->belongsTo(Traveler::class);
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function scopeSaved(Builder $query): Builder
    {
        return $query->whereNotNull('saved_at');
    }

    /** Ceux qui attendent un voyage sur la fiche d'un client. */
    public function scopeWaiting(Builder $query): Builder
    {
        return $query->saved()->whereNotNull('contact_id')->whereNull('trip_file_id');
    }

    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        return $user->isAdmin() ? $query : $query->where('type', '!=', self::SUPPLIER_INVOICE);
    }

    public function isForClient(): bool
    {
        return in_array($this->type, self::FOR_CLIENT, true);
    }

    /** Un apporteur ne retire que ce qu'il a ajouté lui-même. */
    public function removableBy(User $user): bool
    {
        return $user->isAdmin() || $this->created_by === $user->id;
    }

    public function filename(): string
    {
        return trim(preg_replace('/[^\pL\pN ._\-(),]+/u', ' ', (string) $this->name)).'.'.self::FORMATS[$this->mime];
    }

    /** « Passeport de Claire » : Claire. Vide quand le nom ne le dit pas. */
    public function holder(): ?string
    {
        return trim(preg_replace('/^passeport\b\s*(de\b|d[\'’])?/iu', '', (string) $this->name)) ?: null;
    }

    // ---- De la fiche au voyage ------------------------------------------------------------------------------------

    public function moveTo(TripFile $trip, ?int $traveler): void
    {
        abort_if($trip->status === TripFileStatus::Cancelled, 422, 'Ce voyage est annulé.');
        if ($this->type === self::PASSPORT) {
            abort_unless($trip->keepsPassports(), 422, 'Ce voyage est rentré depuis plus de 6 mois : un passeport n\'y est plus gardé.');
            abort_unless($traveler, 422, 'Dites à qui est ce passeport.');
        }
        abort_if($traveler && ! $trip->travelers()->whereKey($traveler)->exists(), 422, 'Ce voyageur n\'est plus dans le dossier.');
        $this->fill(['trip_file_id' => $trip->id, 'traveler_id' => $traveler])->save();
    }

    public function backTo(Contact $contact): void
    {
        $this->fill(['contact_id' => $contact->id, 'trip_file_id' => null, 'traveler_id' => null])->save();
    }

    /**
     * Jusqu'à quand ce passeport attend. Un voyage vendu entre-temps le garde jusqu'à 6 mois après le retour.
     *
     * @return array{until: ?string, sold: bool} `until` vide : le voyage n'a pas encore de date
     */
    public function kept(): array
    {
        $until = $this->erase_on;
        $sold = false;
        foreach ($this->contact->tripFiles as $f) {
            $end = $f->return_on ?? $f->departure_on;
            if ($f->status === TripFileStatus::Cancelled || ($end === null && $f->status === TripFileStatus::Finished)) {
                continue;
            }
            if ($end === null) {
                return ['until' => null, 'sold' => true];
            }
            $day = $end->copy()->addMonthsNoOverflow(TripFile::PASSPORT_MONTHS)->addDay();
            if ($day->gt($until)) {
                [$until, $sold] = [$day, true];
            }
        }

        return ['until' => $until->toDateString(), 'sold' => $sold];
    }

    /** Chaque jour : les passeports dont le voyage ne s'est pas vendu. */
    public static function purgeWaiting(): void
    {
        $due = static::query()->waiting()->where('type', self::PASSPORT)->whereDate('erase_on', '<=', today())->with('contact.tripFiles')->limit(200)->get()
            ->filter(fn (Document $d) => ($until = $d->kept()['until']) !== null && $until <= today()->toDateString());
        foreach ($due->groupBy('contact_id') as $list) {
            self::erase(static::query()->whereKey($list->modelKeys()));
            ActivityLog::record('contact.passports_purged', $list->first()->contact, null, ['count' => $list->count()]);
        }
    }

    // ---- L'effacement ---------------------------------------------------------------------------------------------

    /** Efface pour de bon, fichiers compris, une fois l'écriture en cours validée. */
    public static function erase(Builder $documents): void
    {
        $ids = $documents->withTrashed()->pluck('id');
        if ($ids->isEmpty()) {
            return;
        }
        // D'abord marqués : si le stockage ne répond pas, `sweep` les reprendra.
        static::withTrashed()->whereKey($ids)->update(['deleted_at' => now()->subWeek(), 'name' => null, 'traveler_id' => null]);
        DB::afterCommit(fn () => self::sweep());
    }

    /** Les documents supprimés depuis un jour (on pouvait encore défaire) et les fichiers jamais rangés. */
    public static function sweep(): void
    {
        $old = static::withTrashed()->where(fn ($q) => $q->where('deleted_at', '<', now()->subDay())
            ->orWhere(fn ($w) => $w->whereNull('saved_at')->where('created_at', '<', now()->subDay())))->limit(200)->get();
        foreach ($old as $document) {
            try {
                DocumentStore::delete($document);
                $document->forceDelete();
            } catch (\Throwable $e) {
                report($e);

                return; // le stockage ne répond pas : la prochaine fois
            }
        }
    }
}
