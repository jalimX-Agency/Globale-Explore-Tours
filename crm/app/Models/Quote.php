<?php

namespace App\Models;

use App\Enums\QuoteStatus;
use App\Enums\RequestStage;
use App\Services\ReferenceGenerator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class Quote extends Model
{
    // Conditions de réservation du site, articles 3 et 4.
    public const DEPOSIT_PERCENT = 33;

    public const BALANCE_DAYS = 40;

    public const VAT_RATES = [0, 10, 20];

    protected $attributes = [
        'status' => 'brouillon',
        'version' => 1,
        'currency' => 'EUR',
        'total_cents' => 0,
        'validity_days' => 7,
    ];

    protected $fillable = [
        'travel_request_id', 'reference', 'version', 'status', 'subject', 'destination', 'departure_on',
        'return_on', 'travelers_count', 'valid_until', 'currency', 'total_cents', 'conditions', 'sent_at', 'created_by',
        'program', 'validity_days', 'closed_at', 'refusal_reason', 'client_name', 'client_address',
    ];

    protected function casts(): array
    {
        return [
            'status' => QuoteStatus::class,
            'departure_on' => 'date',
            'return_on' => 'date',
            'valid_until' => 'date',
            'sent_at' => 'datetime',
            'closed_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Quote $q) {
            $q->reference ??= ReferenceGenerator::next();
            $q->valid_until ??= today()->addDays($q->validity_days)->toDateString(); // recalculée à l'envoi
        });

        // La référence est non modifiable (6.5) ; un devis envoyé est figé (RG15).
        static::updating(function (Quote $q) {
            if ($q->isDirty('reference')) {
                throw new \DomainException('La référence est non modifiable.');
            }
            if ($q->getOriginal('status') !== QuoteStatus::Draft && $q->getOriginal('status') !== QuoteStatus::Draft->value) {
                $allowed = ['status', 'sent_at', 'closed_at', 'refusal_reason', 'updated_at'];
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

    public function tripFile(): HasOne
    {
        return $this->hasOne(TripFile::class);
    }

    /** Une seule version compte par référence : la dernière. */
    public function scopeLatestVersion(Builder $query): Builder
    {
        return $query->whereRaw('quotes.version = (select max(v.version) from quotes v where v.reference = quotes.reference)');
    }

    public function scopeExpired(Builder $query): Builder
    {
        return $query->where('status', QuoteStatus::Sent)->whereDate('valid_until', '<', today());
    }

    /** Chez le client, et encore valable. */
    public function scopePending(Builder $query): Builder
    {
        return $query->where('status', QuoteStatus::Sent)->whereDate('valid_until', '>=', today());
    }

    /** À relancer : la relance de la demande est due, ou le devis expire aujourd'hui ou demain (RG16). */
    public function scopeToFollowUp(Builder $query): Builder
    {
        return $query->pending()
            ->whereHas('travelRequest', fn ($r) => $r->whereNotIn('stage', [RequestStage::Won, RequestStage::Lost]))
            ->where(fn ($w) => $w
                ->whereDate('valid_until', '<=', today()->addDay())
                ->orWhereHas('travelRequest', fn ($r) => $r->where('next_follow_up_at', '<=', now()->endOfDay())));
    }

    /** RG16 : un devis envoyé expire tout seul à sa date de validité ; rien n'est réécrit en base. */
    public function currentStatus(): QuoteStatus
    {
        return $this->status === QuoteStatus::Sent && $this->valid_until?->lt(today()) ? QuoteStatus::Expired : $this->status;
    }

    public function isLatest(): bool
    {
        return ! static::where('reference', $this->reference)->where('version', '>', $this->version)->exists();
    }

    /** La date imprimée : celle de l'envoi, ou aujourd'hui tant que c'est un brouillon. */
    public function issuedOn(): Carbon
    {
        return ($this->sent_at ?? now())->copy()->startOfDay();
    }

    public function validUntil(): Carbon
    {
        return $this->status === QuoteStatus::Draft ? today()->addDays($this->validity_days) : $this->valid_until;
    }

    /**
     * Acompte à la réservation puis solde 40 jours avant le départ ; tout de suite si le départ est plus proche.
     *
     * @return array{deposit_cents: int, balance_cents: int, balance_due_on: string|null}|null
     */
    public function schedule(): ?array
    {
        return $this->departure_on ? self::split($this->total_cents, $this->departure_on, $this->issuedOn()) : null;
    }

    /**
     * La règle de paiement elle-même : la part demandée à la vente et le solde, d'après le jour où le client s'engage.
     *
     * @return array{deposit_cents: int, balance_cents: int, balance_due_on: string|null}
     */
    public static function split(int $total, ?Carbon $departure, Carbon $soldOn): array
    {
        $due = $departure?->copy()->subDays(self::BALANCE_DAYS);
        if ($due?->lte($soldOn)) {
            return ['deposit_cents' => $total, 'balance_cents' => 0, 'balance_due_on' => null];
        }
        $deposit = (int) round($total * self::DEPOSIT_PERCENT / 100);

        return ['deposit_cents' => $deposit, 'balance_cents' => $total - $deposit, 'balance_due_on' => $due?->toDateString()];
    }

    /** TVA contenue dans le prix, par taux. @return array<int, int> */
    public function vatIncluded(): array
    {
        return $this->lines->where('vat_rate', '>', 0)->groupBy('vat_rate')->sortKeysDesc()
            ->map(fn ($lines, $rate) => (int) $lines->sum(fn ($l) => round($l->totalCents() * $rate / (100 + $rate))))->all();
    }

    public function recalculateTotal(): void
    {
        $this->forceFill(['total_cents' => (int) $this->lines()->get()->sum(fn ($l) => $l->totalCents())])->saveQuietly();
    }

    /** Ce qui manque pour l'envoyer, par champ. */
    public function missing(): array
    {
        $lines = $this->lines()->get();

        return array_filter([
            'subject' => blank($this->subject) ? 'Donnez un titre au séjour.' : null,
            'departure_on' => ! $this->departure_on ? 'Date de départ obligatoire.' : ($this->departure_on->lt(today()) ? 'Le départ est déjà passé.' : null),
            'return_on' => ! $this->return_on ? 'Date de retour obligatoire.' : ($this->departure_on && $this->return_on->lt($this->departure_on) ? 'Le retour est avant le départ.' : null),
            'lines' => $lines->sum(fn ($l) => $l->totalCents()) <= 0 ? 'Ajoutez au moins un prix.'
                : ($lines->contains(fn ($l) => $l->unit_price_cents !== 0 && blank($l->label)) ? 'Donnez un nom à chaque prix.' : null),
        ]);
    }

    /** RG18 : le devis part chez le client et se fige ; la demande avance, avec une relance à J+3 (RG9). */
    public function markSent(): void
    {
        DB::transaction(function () {
            $quote = static::lockForUpdate()->findOrFail($this->id);
            if ($quote->status !== QuoteStatus::Draft) {
                throw new \DomainException('Ce devis est déjà parti.');
            }
            if ($missing = $quote->missing()) {
                throw new \DomainException(reset($missing));
            }
            $request = $quote->travelRequest;
            $quote->update([
                'status' => QuoteStatus::Sent,
                'sent_at' => now(),
                'valid_until' => today()->addDays($quote->validity_days),
                'client_name' => $request->contact->fullName(),
                'client_address' => $request->contact->printedDetails(),
            ]);
            $request->advanceTo(RequestStage::QuoteSent);
            $request->update(['next_follow_up_at' => today()->addDays(3)->setTime(9, 0)]);
        });
        $this->refresh();
    }

    /** RG19 : le dossier de voyage naît du devis, la demande est gagnée. */
    public function accept(): TripFile
    {
        $file = DB::transaction(function () {
            $quote = $this->lockedForAnswer();
            if ($quote->currentStatus() === QuoteStatus::Expired) {
                throw new \DomainException('Ce devis a expiré : préparez une nouvelle version avec les prix du jour.');
            }
            $quote->update(['status' => QuoteStatus::Accepted, 'closed_at' => now()]);
            $quote->travelRequest->advanceTo(RequestStage::Won);

            return TripFile::fromAcceptedQuote($quote);
        });
        $this->refresh();

        return $file;
    }

    public function refuse(string $reason): void
    {
        DB::transaction(fn () => $this->lockedForAnswer()
            ->update(['status' => QuoteStatus::Refused, 'closed_at' => now(), 'refusal_reason' => $reason]));
        $this->refresh();
    }

    /** Son dossier est supprimé : le client n'avait pas vraiment accepté, le devis attend de nouveau sa réponse. */
    public function reopen(): void
    {
        $this->update(['status' => QuoteStatus::Sent, 'closed_at' => null]);
    }

    private function lockedForAnswer(): self
    {
        $quote = static::lockForUpdate()->findOrFail($this->id);
        if ($quote->status !== QuoteStatus::Sent) {
            throw new \DomainException('Ce devis n\'attend pas de réponse.');
        }
        if (! $quote->isLatest()) {
            throw new \DomainException('Une version plus récente existe : répondez sur celle-là.');
        }

        return $quote;
    }

    /** RG15 : copie le devis en V+1 (brouillon) avec ses lignes ; l'ancienne version reste intacte. */
    public function newVersion(): self
    {
        return DB::transaction(function () {
            $copy = $this->replicate(['status', 'sent_at', 'version', 'valid_until', 'closed_at', 'refusal_reason', 'client_name', 'client_address']);
            $copy->reference = $this->reference;
            $copy->version = (int) static::where('reference', $this->reference)->max('version') + 1;
            $copy->status = QuoteStatus::Draft;
            $copy->save();
            foreach ($this->lines as $line) {
                $copy->lines()->create($line->only(['label', 'quantity', 'unit_price_cents', 'vat_rate', 'position']));
            }
            $copy->recalculateTotal();

            return $copy;
        });
    }
}
