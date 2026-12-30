<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Une agence partenaire. Ses conditions sont un texte : aucun montant n'est calculé ici. */
class Partner extends Model
{
    /** Ce qu'elle fait dans un dossier, et la case de sa fiche qui le dit. */
    public const ROLES = ['organise' => 'runs_trips', 'envoie' => 'sends_clients'];

    protected $fillable = ['name', 'country', 'conditions', 'notes', 'runs_trips', 'sends_clients', 'archived_at'];

    protected $attributes = ['runs_trips' => false, 'sends_clients' => false];

    protected function casts(): array
    {
        return ['runs_trips' => 'boolean', 'sends_clients' => 'boolean', 'archived_at' => 'datetime'];
    }

    public function contacts(): HasMany
    {
        return $this->hasMany(PartnerContact::class)->orderBy('id');
    }

    public function tripFiles(): BelongsToMany
    {
        return $this->belongsToMany(TripFile::class)->withPivot('role', 'reference')->withTimestamps();
    }

    /** @return list<string> */
    public function roles(): array
    {
        return array_keys(array_filter(self::ROLES, fn ($field) => $this->{$field}));
    }

    /** La même agence écrite autrement (accents, majuscules, espaces) reste la même. */
    public static function named(string $name, ?int $except = null): ?self
    {
        $key = fn (string $n) => preg_replace('/[^a-z0-9]+/', '', Contact::searchable($n)) ?: mb_strtolower(trim($n));

        return static::query()->when($except, fn ($q) => $q->whereKeyNot($except))->get()->first(fn (self $p) => $key($p->name) === $key($name));
    }
}
