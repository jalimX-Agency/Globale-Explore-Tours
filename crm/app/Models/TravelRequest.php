<?php

namespace App\Models;

use App\Enums\RequestStage;
use App\Models\Concerns\VisibleToApporteur;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TravelRequest extends Model
{
    use VisibleToApporteur;

    protected $attributes = [
        'stage' => 'nouveau',
        'source' => 'autre',
    ];

    protected $fillable = [
        'contact_id', 'stage', 'source', 'destination', 'budget_cents', 'desired_start', 'desired_end',
        'travelers_count', 'lost_reason', 'next_follow_up_at', 'owner_id', 'apporteur_id', 'external_uid', 'notes',
    ];

    protected function casts(): array
    {
        return [
            'stage' => RequestStage::class,
            'desired_start' => 'date',
            'desired_end' => 'date',
            'next_follow_up_at' => 'datetime',
        ];
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function quotes(): HasMany
    {
        return $this->hasMany(Quote::class);
    }

    /** Les demandes d'une fiche archivée sortent des listes, du pipeline et du tableau de bord. */
    public function scopeLive($query)
    {
        return $query->whereHas('contact', fn ($c) => $c->whereNull('archived_at'));
    }

    /** Transition contrôlée du pipeline ; « Perdu » exige un motif (6.2). */
    public function moveTo(RequestStage $to, ?string $lostReason = null): void
    {
        if (! in_array($to, $this->stage->allowedNext(), true)) {
            throw new \DomainException("Transition impossible : {$this->stage->label()} → {$to->label()}.");
        }
        if ($to === RequestStage::Lost && blank($lostReason)) {
            throw new \DomainException('Un motif de perte est obligatoire.');
        }
        $this->update(['stage' => $to, 'lost_reason' => $to === RequestStage::Lost ? $lostReason : null]);
    }

    /** RG8 : tout prospect actif doit avoir une prochaine relance. */
    public function scopeMissingFollowUp($query)
    {
        return $query->whereNotIn('stage', [RequestStage::Won->value, RequestStage::Lost->value])
            ->whereNull('next_follow_up_at');
    }
}
