<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** La part d'un voyage dans un versement. */
class CommissionPayoutLine extends Model
{
    public $timestamps = false;

    protected $fillable = ['commission_payout_id', 'trip_file_id', 'amount_cents'];

    public function payout(): BelongsTo
    {
        return $this->belongsTo(CommissionPayout::class, 'commission_payout_id');
    }

    public function tripFile(): BelongsTo
    {
        return $this->belongsTo(TripFile::class);
    }
}
