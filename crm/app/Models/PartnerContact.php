<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PartnerContact extends Model
{
    protected $fillable = ['name', 'job', 'phone', 'email', 'urgent'];

    protected function casts(): array
    {
        return ['urgent' => 'boolean'];
    }
}
