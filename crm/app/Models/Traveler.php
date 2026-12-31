<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

// Le numéro de passeport ne sort jamais en sérialisation (RG12 : affichage explicite et journalisé).
#[Hidden(['passport_number'])]
class Traveler extends Model
{
    protected $fillable = [
        'trip_file_id', 'contact_id', 'first_name', 'last_name', 'birth_date', 'nationality',
        'passport_number', 'passport_expires_on', 'special_needs', 'is_main',
    ];

    protected function casts(): array
    {
        return [
            'birth_date' => 'date',
            'passport_expires_on' => 'date',
            'passport_number' => 'encrypted',
            'is_main' => 'boolean',
        ];
    }

    public function tripFile(): BelongsTo
    {
        return $this->belongsTo(TripFile::class);
    }

    public function name(): string
    {
        return trim($this->first_name.' '.$this->last_name);
    }

    /** RG20 : ce qu'il faut pour confirmer le dossier. Le passeport peut venir plus tard. */
    public function isComplete(): bool
    {
        return filled($this->first_name) && filled($this->last_name) && $this->birth_date !== null;
    }

    /** RG13 : le passeport expire moins de 6 mois après le retour. */
    public function passportExpiresSoon(?\DateTimeInterface $returnOn): bool
    {
        return $this->passport_expires_on !== null && $returnOn !== null
            && $this->passport_expires_on->lt(Carbon::instance($returnOn)->addMonthsNoOverflow(6));
    }
}
