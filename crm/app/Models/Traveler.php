<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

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

    /** RG13 : le passeport expire moins de 6 mois après le retour. */
    public function passportExpiresSoon(?\DateTimeInterface $returnOn): bool
    {
        return $this->passport_expires_on !== null && $returnOn !== null
            && $this->passport_expires_on->lt(\Illuminate\Support\Carbon::instance($returnOn)->addMonths(6));
    }
}
