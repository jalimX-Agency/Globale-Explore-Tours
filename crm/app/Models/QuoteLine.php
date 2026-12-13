<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class QuoteLine extends Model
{
    protected $fillable = ['quote_id', 'label', 'quantity', 'unit_price_cents', 'position'];

    public function quote(): BelongsTo
    {
        return $this->belongsTo(Quote::class);
    }
}
