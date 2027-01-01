<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Un fichier repris dans le CRM. Les lignes du fichier ne sont pas gardées : seulement ce qu'elles ont ajouté. */
class Import extends Model
{
    protected $fillable = ['uid', 'file_name', 'columns', 'answers', 'counts', 'created_by', 'cancelled_at'];

    protected function casts(): array
    {
        return ['columns' => 'array', 'answers' => 'array', 'counts' => 'array', 'cancelled_at' => 'datetime'];
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function contacts(): HasMany
    {
        return $this->hasMany(Contact::class);
    }

    public function tripFiles(): HasMany
    {
        return $this->hasMany(TripFile::class);
    }
}
