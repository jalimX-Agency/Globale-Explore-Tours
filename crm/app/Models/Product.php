<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

/** Une prestation vendue souvent. Un devis en recopie le nom et le prix : la modifier ne change aucun devis déjà écrit. */
class Product extends Model
{
    use SoftDeletes;

    public const TYPES = ['circuit', 'excursion', 'activite', 'hebergement', 'transport', 'assistance'];

    public const UNITS = ['personne', 'voyage', 'nuit'];

    protected $fillable = ['name', 'type', 'destination', 'price_cents', 'unit', 'vat_rate'];

    protected function casts(): array
    {
        return ['price_cents' => 'integer', 'vat_rate' => 'integer'];
    }

    /** La même prestation écrite autrement (accents, majuscules, espaces) reste la même. */
    public static function named(string $name, ?int $except = null): ?self
    {
        $key = fn (string $n) => preg_replace('/[^a-z0-9]+/', '', Contact::searchable($n)) ?: mb_strtolower(trim($n));

        return static::query()->when($except, fn ($q) => $q->whereKeyNot($except))->get()->first(fn (self $p) => $key($p->name) === $key($name));
    }
}
