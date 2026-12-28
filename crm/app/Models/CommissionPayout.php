<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Un versement fait à un apporteur, noté à la main : le CRM n'envoie pas d'argent. */
class CommissionPayout extends Model
{
    public const METHODS = ['virement', 'especes', 'cheque'];

    protected $fillable = ['apporteur_id', 'paid_on', 'method', 'invoice_number', 'amount_cents', 'created_by'];

    protected function casts(): array
    {
        return ['paid_on' => 'date'];
    }

    public function apporteur(): BelongsTo
    {
        return $this->belongsTo(Apporteur::class);
    }

    public function lines(): HasMany
    {
        return $this->hasMany(CommissionPayoutLine::class);
    }
}
