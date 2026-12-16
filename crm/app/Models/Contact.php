<?php

namespace App\Models;

use App\Models\Concerns\VisibleToApporteur;
use App\Services\ContactNormalizer;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Contact extends Model
{
    use VisibleToApporteur;

    protected $fillable = [
        'civility', 'first_name', 'last_name', 'email', 'phone', 'whatsapp', 'address', 'country',
        'nationality', 'language', 'source', 'origin_page', 'apporteur_id', 'consent_at',
        'consent_channel', 'consent_text', 'opted_out', 'tags', 'last_activity_at', 'archived_at',
        'created_by', 'updated_by',
    ];

    protected function casts(): array
    {
        return [
            'tags' => 'array',
            'opted_out' => 'boolean',
            'consent_at' => 'datetime',
            'last_activity_at' => 'datetime',
            'archived_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (Contact $c) {
            $c->email_normalized = ContactNormalizer::email($c->email);
            $c->phone_e164 = ContactNormalizer::phone($c->phone);

            // RG1 : email ou téléphone obligatoire.
            if ($c->email_normalized === null && $c->phone_e164 === null) {
                throw new \InvalidArgumentException('Un email ou un téléphone est obligatoire.');
            }
        });
    }

    public function apporteur(): BelongsTo
    {
        return $this->belongsTo(Apporteur::class);
    }

    public function travelRequests(): HasMany
    {
        return $this->hasMany(TravelRequest::class);
    }

    public function tripFiles(): HasMany
    {
        return $this->hasMany(TripFile::class);
    }

    /** Contact existant partageant l'email ou le téléphone (détection de doublon). */
    public static function findDuplicate(?string $email, ?string $phone, ?int $ignoreId = null): ?self
    {
        $e = ContactNormalizer::email($email);
        $p = ContactNormalizer::phone($phone);
        if ($e === null && $p === null) {
            return null;
        }

        return static::query()
            ->when($ignoreId, fn (Builder $q) => $q->whereKeyNot($ignoreId))
            ->where(function (Builder $q) use ($e, $p) {
                if ($e !== null) {
                    $q->orWhere('email_normalized', $e);
                }
                if ($p !== null) {
                    $q->orWhere('phone_e164', $p);
                }
            })
            ->first();
    }

    /** contact / prospect / client : état déduit, jamais saisi (6.1). */
    public function state(): string
    {
        if ($this->tripFiles()->whereIn('status', ['confirme', 'solde', 'termine'])->exists()) {
            return 'client';
        }

        return $this->travelRequests()->whereNotIn('stage', ['gagne', 'perdu'])->exists() ? 'prospect' : 'contact';
    }
}
