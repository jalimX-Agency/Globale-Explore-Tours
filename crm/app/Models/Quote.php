<?php

namespace App\Models;

use App\Enums\QuoteStatus;
use App\Services\ReferenceGenerator;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Quote extends Model
{

    protected $attributes = [
        'status' => 'brouillon',
        'version' => 1,
        'currency' => 'EUR',
        'total_cents' => 0,
    ];
    protected $fillable = [
        'travel_request_id', 'reference', 'version', 'status', 'subject', 'destination', 'departure_on',
        'return_on', 'travelers_count', 'valid_until', 'currency', 'total_cents', 'conditions', 'sent_at', 'created_by',
    ];

    protected function casts(): array
    {
        return [
            'status' => QuoteStatus::class,
            'departure_on' => 'date',
            'return_on' => 'date',
            'valid_until' => 'date',
            'sent_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Quote $q) {
            $q->reference ??= ReferenceGenerator::quote();
            $q->valid_until ??= now()->addDays(30)->toDateString(); // RG16
        });

        // La référence est non modifiable (6.5) ; un devis envoyé est figé (RG15).
        static::updating(function (Quote $q) {
            if ($q->isDirty('reference')) {
                throw new \DomainException('La référence est non modifiable.');
            }
            if ($q->getOriginal('status') !== QuoteStatus::Draft && $q->getOriginal('status') !== QuoteStatus::Draft->value) {
                $allowed = ['status', 'sent_at', 'updated_at'];
                if (array_diff(array_keys($q->getDirty()), $allowed) !== []) {
                    throw new \DomainException('Un devis envoyé ne se modifie pas : créez une nouvelle version.');
                }
            }
        });
    }

    public function travelRequest(): BelongsTo
    {
        return $this->belongsTo(TravelRequest::class);
    }

    public function lines(): HasMany
    {
        return $this->hasMany(QuoteLine::class)->orderBy('position');
    }

    public function recalculateTotal(): void
    {
        $this->forceFill(['total_cents' => (int) $this->lines()->get()->sum(fn ($l) => $l->quantity * $l->unit_price_cents)])->saveQuietly();
    }

    /** RG15 : copie le devis en V+1 (brouillon) avec ses lignes ; l'ancienne version reste intacte. */
    public function newVersion(): self
    {
        $copy = $this->replicate(['status', 'sent_at', 'version']);
        $copy->reference = $this->reference;
        $copy->version = (int) static::where('reference', $this->reference)->max('version') + 1;
        $copy->status = QuoteStatus::Draft;
        $copy->save();
        foreach ($this->lines as $line) {
            $copy->lines()->create($line->only(['label', 'quantity', 'unit_price_cents', 'position']));
        }
        $copy->recalculateTotal();

        return $copy;
    }
}
