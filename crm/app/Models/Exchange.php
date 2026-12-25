<?php

namespace App\Models;

use App\Services\EmailTemplates;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class Exchange extends Model
{
    protected $fillable = [
        'channel', 'direction', 'occurred_at', 'subject', 'body', 'exchangeable_type', 'exchangeable_id', 'user_id',
        'template', 'uid', 'travel_request_id', 'trip_file_id',
    ];

    protected function casts(): array
    {
        return ['occurred_at' => 'datetime'];
    }

    public function exchangeable(): MorphTo
    {
        return $this->morphTo();
    }

    /** Un message écrit depuis le CRM : ce qu'on en dit à côté du devis ou du dossier. */
    public function brief(): array
    {
        return ['template' => $this->template, 'name' => self::templateName($this->template), 'at' => $this->occurred_at->toIso8601String()];
    }

    public static function templateName(?string $key): string
    {
        return EmailTemplates::ALL[$key][0] ?? 'Message libre';
    }
}
