<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/** Une copie complète du CRM : un fichier de données chiffré, et la liste des documents rangés à côté. */
class Backup extends Model
{
    public const NIGHT = 'nuit';

    public const MANUAL = 'main';

    public const BEFORE = 'avant';

    protected $attributes = ['state' => 'en_cours', 'step' => 'donnees', 'attempts' => 0, 'copied' => 0, 'size' => 0];

    protected $fillable = ['file', 'kind', 'state', 'step', 'attempts', 'error', 'size', 'counts', 'documents', 'copied', 'key_print', 'taken_at', 'tested_at', 'test_ok', 'created_by'];

    protected function casts(): array
    {
        return ['counts' => 'array', 'documents' => 'array', 'taken_at' => 'datetime', 'tested_at' => 'datetime', 'test_ok' => 'boolean'];
    }

    public function scopeComplete(Builder $query): Builder
    {
        return $query->where('state', 'complete');
    }

    public function dataPath(): string
    {
        return "copies/{$this->file}.data";
    }

    /** Écrit en dernier : sans lui, la copie n'est pas finie. */
    public function metaPath(): string
    {
        return "copies/{$this->file}.meta";
    }

    public static function filePath(string $path, int $part): string
    {
        return "files/$path/$part";
    }
}
