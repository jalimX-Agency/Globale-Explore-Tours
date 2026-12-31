<?php

namespace App\Models;

use App\Services\DocumentStore;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\DB;

/**
 * Un fichier d'un dossier de voyage. Il est chiffré et découpé en morceaux par DocumentStore ; cette ligne dit ce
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

    /** Type du fichier, lu dans son contenu => extension. */
    public const FORMATS = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];

    public const MAX_BYTES = 15 * 1024 * 1024;

    protected $attributes = ['size' => 0, 'parts' => 0, 'client_has_old' => false];

    protected $fillable = ['uid', 'trip_file_id', 'traveler_id', 'created_by', 'type', 'name', 'mime', 'size', 'parts', 'path', 'sent_at', 'client_has_old', 'saved_at'];

    protected function casts(): array
    {
        return ['sent_at' => 'datetime', 'saved_at' => 'datetime', 'client_has_old' => 'boolean'];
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
