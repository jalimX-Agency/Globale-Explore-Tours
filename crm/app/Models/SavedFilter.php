<?php

namespace App\Models;

use App\Services\Tags;
use Illuminate\Database\Eloquent\Model;

/** Un filtre de la liste des clients, gardé par une personne pour elle seule. */
class SavedFilter extends Model
{
    public const MOST = 20;

    protected $fillable = ['user_id', 'name', 'query'];

    protected function casts(): array
    {
        return ['query' => 'array'];
    }

    protected static function booted(): void
    {
        static::saving(fn (self $f) => $f->name_key = Tags::key($f->name));
    }
}
