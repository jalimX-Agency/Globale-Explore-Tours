<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SiteMessage extends Model
{
    protected $fillable = [
        'name', 'email', 'phone', 'subject', 'message', 'language', 'read',
        'contact_id', 'travel_request_id', 'received_at',
    ];

    protected function casts(): array
    {
        return ['read' => 'boolean', 'received_at' => 'datetime'];
    }
}
