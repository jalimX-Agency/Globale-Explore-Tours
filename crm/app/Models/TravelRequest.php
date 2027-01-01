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
        'travelers_count', 'lost_reason', 'next_follow_up_at', 'owner_id', 'apporteur_id', 'external_uid', 'notes', 'created_with_quote',
    ];

    protected function casts(): array
    {
        return [
            'stage' => RequestStage::class,
            'desired_start' => 'date',
            'desired_end' => 'date',
            'next_follow_up_at' => 'datetime',
            'created_with_quote' => 'boolean',
        ];
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function apporteur(): BelongsTo
    {
        return $this->belongsTo(Apporteur::class);
    }

    /** Qui suit la demande ; vide pour ce que le site a envoyé. */
    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function quotes(): HasMany
    {
        return $this->hasMany(Quote::class);
    }

    /** Née avec ce seul devis et jamais touchée depuis : si le brouillon est supprimé, elle n'a plus de raison d'être. */
    public function goesWithDraft(): bool
    {
        return $this->created_with_quote
            && $this->stage === RequestStage::InDiscussion
            && $this->updated_at->equalTo($this->created_at)
            && $this->quotes()->count() === 1
            && ! Exchange::whereMorphedTo('exchangeable', $this->contact)->where('created_at', '>=', $this->created_at)->exists()
            && ! Task::whereMorphedTo('taskable', $this)->exists();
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

    /**
     * Fait avancer la demande jusqu'à une étape en passant par celles d'avant, avec une seule ligne au journal.
     * Déjà rendue là ou plus loin, elle ne bouge pas.
     */
    public function advanceTo(RequestStage $to): void
    {
        $from = $this->stage;
        $path = [RequestStage::New, RequestStage::ToContact, RequestStage::InDiscussion, RequestStage::QuoteSent, RequestStage::Won];
        if ($from === RequestStage::Lost) {
            throw new \DomainException('La demande est classée « Perdu » : rouvrez-la d\'abord.');
        }
        $at = array_search($from, $path, true);
        $steps = array_slice($path, $at + 1, max(0, array_search($to, $path, true) - $at));
        foreach ($steps as $step) {
            $this->moveTo($step);
        }
        if ($steps !== []) {
            ActivityLog::record('request.stage', $this, ['stage' => $from->value], ['stage' => $to->value]);
        }
    }

    /** On a parlé ou écrit au client : l'étape suit toute seule, sans jamais reculer. */
    public function touched(RequestStage $to): void
    {
        if ($this->stage->isActive()) {
            $this->advanceTo($to);
        }
    }

    /** Le dossier de cette vente est supprimé : le voyage revient en discussion, avec une relance demain (RG8). */
    public function reopenAfterSale(RequestStage $to): void
    {
        if ($this->stage !== RequestStage::Won) {
            return;
        }
        $this->update(['stage' => $to, 'next_follow_up_at' => now()->addDay()->setTime(9, 0)]);
        ActivityLog::record('request.stage', $this, ['stage' => RequestStage::Won->value], ['stage' => $to->value]);
    }

    /** RG8 : tout prospect actif doit avoir une prochaine relance. */
    public function scopeMissingFollowUp($query)
    {
        return $query->whereNotIn('stage', [RequestStage::Won->value, RequestStage::Lost->value])
            ->whereNull('next_follow_up_at');
    }
}
