<?php

namespace App\Models;

use App\Enums\TripFileStatus;
use App\Models\Concerns\VisibleToApporteur;
use App\Services\CommissionCalculator;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TripFile extends Model
{
    use VisibleToApporteur;

    protected $attributes = [
        'status' => 'en_attente',
        'currency' => 'EUR',
        'total_cents' => 0,
        'deposit_cents' => 0,
        'paid_cents' => 0,
    ];

    protected $fillable = [
        'reference', 'quote_id', 'contact_id', 'apporteur_id', 'owner_id', 'status', 'circuit', 'departure_on',
        'return_on', 'currency', 'total_cents', 'deposit_cents', 'paid_cents', 'cancel_reason',
    ];

    protected function casts(): array
    {
        return ['status' => TripFileStatus::class, 'departure_on' => 'date', 'return_on' => 'date'];
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function apporteur(): BelongsTo
    {
        return $this->belongsTo(Apporteur::class);
    }

    public function travelers(): HasMany
    {
        return $this->hasMany(Traveler::class);
    }

    public function balanceCents(): int
    {
        return max(0, $this->total_cents - $this->paid_cents);
    }

    public function commissionCents(): int
    {
        return CommissionCalculator::forTotal($this->total_cents, $this->apporteur);
    }

    /** RG20 : pas de confirmation sans voyageurs complets (identité + date de naissance). */
    public function confirm(int $depositCents): void
    {
        $travelers = $this->travelers()->get(); // jamais le cache de relation
        if ($travelers->isEmpty() || $travelers->contains(fn ($t) => blank($t->first_name) || blank($t->last_name) || $t->birth_date === null)) {
            throw new \DomainException('Voyageurs incomplets : identité et date de naissance obligatoires.');
        }
        $this->update(['status' => TripFileStatus::Confirmed, 'deposit_cents' => $depositCents, 'paid_cents' => $depositCents]);
    }

    /** Crée le dossier d'un devis accepté (RG19) : référence, lignes agrégées et montants recopiés. */
    public static function fromAcceptedQuote(Quote $quote): self
    {
        $request = $quote->travelRequest()->with('contact')->firstOrFail();

        return static::create([
            'reference' => $quote->reference,
            'quote_id' => $quote->id,
            'contact_id' => $request->contact_id,
            'apporteur_id' => $request->apporteur_id,
            'owner_id' => $request->owner_id,
            'circuit' => $quote->destination ?? $quote->subject,
            'departure_on' => $quote->departure_on,
            'return_on' => $quote->return_on,
            'currency' => $quote->currency,
            'total_cents' => $quote->total_cents,
        ]);
    }
}
