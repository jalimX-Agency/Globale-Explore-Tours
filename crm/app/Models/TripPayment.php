<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** RG22 : un paiement reçu, saisi à la main. Le total du dossier se recalcule dans TripFile::sync(). */
class TripPayment extends Model
{
    public const METHODS = ['virement', 'carte', 'especes', 'cheque'];

    /** Repris d'un ancien fichier, qui ne le disait pas. Ne se choisit pas à la saisie. */
    public const UNKNOWN = 'inconnu';

    protected $fillable = ['trip_file_id', 'amount_cents', 'received_on', 'method', 'note', 'created_by'];

    protected function casts(): array
    {
        return ['received_on' => 'date'];
    }

    public function tripFile(): BelongsTo
    {
        return $this->belongsTo(TripFile::class);
    }
}
