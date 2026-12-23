<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class QuoteLine extends Model
{
    protected $fillable = ['quote_id', 'label', 'quantity', 'unit_price_cents', 'vat_rate', 'position'];

    public function quote(): BelongsTo
    {
        return $this->belongsTo(Quote::class);
    }

    public function totalCents(): int
    {
        return $this->quantity * $this->unit_price_cents;
    }
}
