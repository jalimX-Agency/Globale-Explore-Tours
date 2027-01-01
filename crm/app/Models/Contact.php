<?php

namespace App\Models;

use App\Models\Concerns\VisibleToApporteur;
use App\Services\ContactNormalizer;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Str;

class Contact extends Model
{
    use VisibleToApporteur;

    public const TRIP_TYPES = ['Culture', 'Nature et marche', 'Plage', 'Gastronomie', 'Désert', 'Safari', 'Croisière'];

    public const SEASONS = ['Printemps', 'Été', 'Automne', 'Hiver', 'Vacances scolaires'];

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
            'preferences' => 'array',
            'opted_out' => 'boolean',
            'opted_out_at' => 'datetime',
            'erasure_asked_at' => 'datetime',
            'keep_until' => 'date',
            'anonymized_at' => 'datetime',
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
            $c->search_text = self::searchable($c->first_name, $c->last_name, $c->email, $c->country);

            // RG1 : email ou téléphone obligatoire, sauf pour un ancien client repris d'un fichier qui n'en avait pas.
            $never = $c->exists ? $c->getOriginal('email_normalized') === null && $c->getOriginal('phone_e164') === null : $c->import_id !== null;
            if ($c->email_normalized === null && $c->phone_e164 === null && ! $never && $c->anonymized_at === null) {
                throw new \InvalidArgumentException('Un email ou un téléphone est obligatoire.');
            }
        });
    }

    /** Minuscules sans accents : « López » et « lopez » se valent, sur SQLite comme sur Postgres. */
    public static function searchable(?string ...$parts): string
    {
        return Str::lower(Str::ascii(implode(' ', array_filter($parts))));
    }

    /** Assez de chiffres pour un numéro : « 0003 », la fin d'une référence, n'en est pas un. */
    public static function looksLikePhone(string $term): bool
    {
        return preg_match('/^[\d\s+().\/-]+$/', $term) === 1 && strlen(ltrim(preg_replace('/\D+/', '', $term), '0')) >= 3;
    }

    /**
     * Recherche d'une fiche : chaque mot doit se retrouver (nom, email, pays), dans n'importe quel ordre ;
     * une saisie faite de chiffres est un téléphone, au format local comme international.
     */
    public function scopeSearch(Builder $query, string $term): Builder
    {
        $like = fn (string $s) => '%'.addcslashes($s, '%_\\').'%';

        if (preg_match('/^[\d\s+().\/-]+$/', $term) && preg_match('/\d/', $term)) {
            // « 06 12… » et « 0033 6 12… » : le numéro enregistré commence par +33, sans ces zéros.
            $digits = ltrim(preg_replace('/\D+/', '', $term), '0');

            return $digits === '' ? $query : $query->where('phone_e164', 'like', '%'.$digits.'%');
        }

        foreach (preg_split('/\s+/', self::searchable($term), -1, PREG_SPLIT_NO_EMPTY) as $word) {
            // « % » et « _ » tapés par la personne restent des caractères ordinaires.
            $query->whereRaw("search_text like ? escape '\\'", [$like($word)]);
        }

        return $query;
    }

    public function fullName(): string
    {
        return implode(' ', array_filter([$this->civility, $this->first_name, $this->last_name]));
    }

    /** Ce qu'un devis imprime sous le nom : adresse, pays (sauf si l'adresse le dit déjà), téléphone, email. */
    public function printedDetails(): string
    {
        $address = trim((string) $this->address);
        $known = filled($this->country) && str_contains(self::searchable($address), self::searchable($this->country));

        return implode("\n", array_filter([$address, $known ? null : $this->country, $this->phone, $this->email]));
    }

    public function apporteur(): BelongsTo
    {
        return $this->belongsTo(Apporteur::class);
    }

    public function travelRequests(): HasMany
    {
        return $this->hasMany(TravelRequest::class);
    }

    /** La demande ouverte en dernier. */
    public function latestRequest(): HasOne
    {
        return $this->hasOne(TravelRequest::class)->latestOfMany();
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

    /**
     * Client : une demande gagnée ou un dossier confirmé. La seule définition, partagée par la fiche,
     * les listes et le tableau de bord.
     */
    public function scopeClients(Builder $query): Builder
    {
        return $query->where(fn (Builder $q) => $q
            ->whereHas('travelRequests', fn ($r) => $r->where('stage', 'gagne'))
            ->orWhereHas('tripFiles', fn ($f) => $f->whereIn('status', ['confirme', 'solde', 'termine'])));
    }

    /** contact / prospect / client : état déduit, jamais saisi (6.1). */
    public function state(): string
    {
        if (static::query()->whereKey($this->id)->clients()->exists()) {
            return 'client';
        }

        return $this->travelRequests()->whereNotIn('stage', ['gagne', 'perdu'])->exists() ? 'prospect' : 'contact';
    }
}
