<?php

namespace App\Models;

use App\Enums\TripFileStatus;
use App\Models\Concerns\VisibleToApporteur;
use App\Services\CommissionCalculator;
use App\Services\DocumentStore;
use App\Services\Notices;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Un voyage vendu. Son état ne se choisit pas : il découle des voyageurs, des paiements et des dates (sync()).
 */
class TripFile extends Model
{
    use VisibleToApporteur;

    /** RG14 : les données de passeport s'effacent ce nombre de mois après le retour. */
    public const PASSPORT_MONTHS = 6;

    /** À l'approche du départ, les documents de voyage deviennent la prochaine étape. */
    public const DOCUMENTS_DAYS = 30;

    protected $attributes = [
        'status' => 'en_attente',
        'currency' => 'EUR',
        'total_cents' => 0,
        'deposit_cents' => 0,
        'paid_cents' => 0,
        'refund_cents' => 0,
        'payment_unknown' => false,
    ];

    protected $fillable = [
        'reference', 'quote_id', 'travel_request_id', 'contact_id', 'apporteur_id', 'owner_id', 'status', 'circuit', 'departure_on',
        'return_on', 'currency', 'total_cents', 'deposit_cents', 'paid_cents', 'cancel_reason', 'cancelled_by', 'cancelled_on',
        'refund_cents', 'refunded_on',
    ];

    protected function casts(): array
    {
        return [
            'status' => TripFileStatus::class, 'departure_on' => 'date', 'return_on' => 'date',
            'cancelled_on' => 'date', 'refunded_on' => 'date', 'payment_unknown' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        // Le taux se fixe avec l'apporteur, le jour de la vente : changer son taux ou couper son accès ne touche pas ce qui est vendu.
        static::saving(function (TripFile $f) {
            if ($f->isDirty('apporteur_id')) {
                $a = $f->apporteur_id ? Apporteur::find($f->apporteur_id) : null;
                $f->commission_rate_bp = $a === null ? null : ($a->active ? $a->commission_rate_bp : 0);
            }
        });
        static::deleting(function (TripFile $f) {
            Task::query()->whereMorphedTo('taskable', $f)->delete();
            Document::erase(Document::query()->where('trip_file_id', $f->id));
        });
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function quote(): BelongsTo
    {
        return $this->belongsTo(Quote::class);
    }

    public function travelRequest(): BelongsTo
    {
        return $this->belongsTo(TravelRequest::class);
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function apporteur(): BelongsTo
    {
        return $this->belongsTo(Apporteur::class);
    }

    public function travelers(): HasMany
    {
        return $this->hasMany(Traveler::class)->orderBy('id');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(TripPayment::class)->orderBy('received_on')->orderBy('id');
    }

    /** Ce qui a déjà été versé à un apporteur pour ce voyage. */
    public function commissionLines(): HasMany
    {
        return $this->hasMany(CommissionPayoutLine::class);
    }

    /** Les documents rangés ; les plus anciens d'abord. */
    /** RG14 : six mois après le retour, aucun passeport ne reste. */
    public function keepsPassports(): bool
    {
        return $this->return_on === null || $this->return_on->gte(today()->subMonths(self::PASSPORT_MONTHS));
    }

    /**
     * Ce qui attend sur la fiche du client et peut servir à ce voyage. `for` : le voyageur que le nom du passeport désigne.
     *
     * @return Collection<int, Document>
     */
    public function onRecord(): Collection
    {
        if ($this->status === TripFileStatus::Cancelled) {
            return new Collection;
        }
        $waiting = Document::query()->waiting()->where('contact_id', $this->contact_id)->when(! $this->keepsPassports(), fn ($q) => $q->where('type', '!=', Document::PASSPORT))->orderBy('id')->get();
        $have = $waiting->contains('type', Document::PASSPORT) ? $this->documents()->where('type', Document::PASSPORT)->pluck('traveler_id')->all() : [];
        $words = fn (?string $s) => preg_split('/[^a-z0-9]+/', Contact::searchable($s), -1, PREG_SPLIT_NO_EMPTY);
        foreach ($waiting->where('type', Document::PASSPORT) as $d) {
            $said = $words($d->holder());
            $named = $this->travelers->filter(fn (Traveler $t) => $said && ($first = $words($t->first_name)) && ! array_diff($first, $said));
            $who = $said === [] && $this->travelers->count() === 1 ? $this->travelers->first() : ($named->count() === 1 ? $named->first() : null);
            if ($who && ! in_array($who->id, $have, true)) {
                $d->setAttribute('for', $who->id);
                $have[] = $who->id;
            }
        }

        return $waiting;
    }

    public function documents(): HasMany
    {
        return $this->hasMany(Document::class)->whereNotNull('saved_at')->orderBy('id');
    }

    public function partners(): BelongsToMany
    {
        return $this->belongsToMany(Partner::class)->withPivot('role', 'reference')->withTimestamps()->orderByPivot('id');
    }

    public function messages(): HasMany
    {
        return $this->hasMany(Exchange::class);
    }

    public function import(): BelongsTo
    {
        return $this->belongsTo(Import::class);
    }

    /** Ce que le client doit encore. Un ancien voyage dont on ne sait pas s'il est payé n'est pas une dette. */
    public function balanceCents(): int
    {
        return $this->payment_unknown ? 0 : max(0, $this->total_cents - $this->paid_cents);
    }

    public function commissionCents(): int
    {
        return CommissionCalculator::atRate($this->total_cents, $this->commission_rate_bp ?? 0);
    }

    /**
     * Acompte puis solde, comme sur le devis que le client a reçu ; un prix ou une date corrigés suivent la même règle.
     *
     * @return array{deposit_cents: int, balance_cents: int, balance_due_on: string|null}
     */
    public function schedule(): array
    {
        $soldOn = ($this->quote?->sent_at ?? $this->created_at ?? now())->copy()->startOfDay();

        return Quote::split($this->total_cents, $this->departure_on, $soldOn);
    }

    /** Remet l'état d'accord avec le contenu, et note au journal quand il change. À appeler après chaque écriture. */
    public function sync(): void
    {
        $this->unsetRelation('travelers')->unsetRelation('payments');
        $before = $this->status;
        $this->derive();
        $this->save();
        if ($before !== $this->status && ! in_array(TripFileStatus::Cancelled, [$before, $this->status], true)) {
            ActivityLog::record('trip.status', $this, ['status' => $before->value], ['status' => $this->status->value]);
        }
        // Le client a payé ou complété : le rappel de le relancer n'a plus d'objet.
        if (in_array($this->todo()['code'], ['balance', 'ready', 'documents', 'documents_missing', 'finished', 'cancelled', 'refund'], true)) {
            Task::query()->whereMorphedTo('taskable', $this)->where('origin', 'automatique')->where('status', 'a_faire')->delete();
        }
    }

    /** Tout ce qui découle des voyageurs, des paiements et des dates, sans rien écrire. */
    public function derive(): void
    {
        $this->paid_cents = (int) $this->payments->sum('amount_cents');
        // Un paiement noté : on sait maintenant où en est le client.
        $this->payment_unknown = $this->payment_unknown && $this->paid_cents === 0;
        $this->deposit_cents = $this->schedule()['deposit_cents'];
        $this->search_text = Contact::searchable($this->reference, $this->circuit, ...$this->travelers->map(fn (Traveler $t) => $t->name())->all());
        $this->status = $this->deducedStatus();
    }

    private function deducedStatus(): TripFileStatus
    {
        return match (true) {
            $this->cancelled_on !== null => TripFileStatus::Cancelled,
            // RG21 : terminé le lendemain du retour. Sans aucun paiement, rien ne dit que le voyage a eu lieu.
            // Un ancien voyage repris d'un fichier, lui, a été vendu : seul son paiement est inconnu.
            $this->isPast() && ($this->paid_cents > 0 || $this->payment_unknown) => TripFileStatus::Finished,
            // RG20 : jamais confirmé sans les voyageurs, ni sans l'acompte.
            $this->incomplete()->isNotEmpty() || $this->travelers->isEmpty() || (! $this->payment_unknown && $this->paid_cents < $this->deposit_cents) => TripFileStatus::Pending,
            $this->paid_cents >= $this->total_cents => TripFileStatus::Paid,
            default => TripFileStatus::Confirmed,
        };
    }

    /** Un fichier importé n'a pas toujours la date de retour : ce nombre de jours après le départ, le voyage est terminé. */
    private const LONGEST_DAYS = 30;

    public function isPast(): bool
    {
        $back = $this->return_on ?? ($this->import_id ? $this->departure_on?->copy()->addDays(self::LONGEST_DAYS) : null);

        return $back !== null && $back->lt(today());
    }

    /** Les voyageurs dont il manque le nom, le prénom ou la date de naissance. */
    public function incomplete()
    {
        return $this->travelers->reject(fn (Traveler $t) => $t->isComplete())->values();
    }

    /**
     * La prochaine chose à faire, une seule. `tone` : late (en retard), warn (à faire), quiet (rien d'urgent).
     */
    public function todo(): array
    {
        $rest = $this->balanceCents();
        $missing = $this->incomplete()->count();
        $expiring = $this->travelers->filter(fn (Traveler $t) => $t->passportExpiresSoon($this->return_on))->values();
        $make = fn (string $code, string $tone, array $with = []) => ['code' => $code, 'tone' => $tone, 'missing' => $missing, 'expiring' => $expiring->count()] + $with;

        if ($this->status === TripFileStatus::Cancelled) {
            return $this->refund_cents > 0 && ! $this->refunded_on
                ? $make('refund', 'warn', ['amount_cents' => $this->refund_cents])
                : $make('cancelled', 'quiet', ['amount_cents' => $this->refund_cents]);
        }
        if ($this->payment_unknown) {
            return $make('payment_unknown', $this->isPast() ? 'quiet' : 'warn', ['amount_cents' => $this->total_cents]);
        }
        if ($this->status === TripFileStatus::Finished) {
            return $rest ? $make('unpaid', 'late', ['amount_cents' => $rest]) : $make('finished', 'quiet');
        }
        if ($this->isPast()) {
            return $make('past', 'late', ['amount_cents' => $rest]);
        }

        $schedule = $this->schedule();
        $due = $schedule['balance_due_on'];
        if ($this->paid_cents < $schedule['deposit_cents']) {
            return $make('deposit', 'warn', ['amount_cents' => $schedule['deposit_cents'] - $this->paid_cents, 'all_now' => $due === null && $schedule['balance_cents'] === 0]);
        }
        if ($rest && $due && Carbon::parse($due)->lt(today())) {
            return $make('balance_late', 'late', ['amount_cents' => $rest, 'date' => $due]);
        }
        if ($missing) {
            return $make('travelers', 'warn');
        }
        // Avant le passeport à renouveler : lui peut durer jusqu'au départ, et cacherait les documents.
        if (! $rest && DocumentStore::ready() && $this->departure_on?->betweenIncluded(today(), today()->addDays(self::DOCUMENTS_DAYS))) {
            $documents = $this->documents->filter(fn (Document $d) => $d->isForClient());
            if ($documents->isEmpty()) {
                return $make('documents_missing', 'warn');
            }
            if ($left = $documents->whereNull('sent_at')->count()) {
                return $make('documents', 'warn', ['count' => $left, 'some_sent' => $left < $documents->count()]);
            }
        }
        if ($expiring->isNotEmpty()) {
            $t = $expiring->first();

            return $make('passport', 'warn', ['traveler_id' => $t->id, 'name' => $t->name(), 'date' => $t->passport_expires_on->toDateString()]);
        }

        if ($rest) {
            return $make('balance', 'quiet', ['amount_cents' => $rest, 'date' => $due]);
        }

        return $make('ready', 'quiet');
    }

    /**
     * Tout ce qui manque avant de partir, avec les règles de todo() qui, elle, n'en dit qu'une.
     * `tone` : late (en retard ou bloquant), warn (à faire), quiet (à savoir, rien à faire encore).
     *
     * @return list<array{code: string, tone: string, amount_cents?: int, date?: string, count?: int, name?: string}>
     */
    public function missing(): array
    {
        $out = [];
        $days = $this->departure_on ? (int) today()->diffInDays($this->departure_on, false) : null;
        if ($days === null || $this->return_on === null) {
            $out[] = ['code' => 'dates', 'tone' => 'warn', 'date' => $this->departure_on?->toDateString()];
        }

        $schedule = $this->schedule();
        $rest = $this->balanceCents();
        $due = $schedule['balance_due_on'];
        if ($this->payment_unknown) {
            $out[] = ['code' => 'payment_unknown', 'tone' => 'warn'];
        } elseif ($this->paid_cents < $schedule['deposit_cents']) {
            // À une semaine du départ, un voyage pas payé ne peut plus attendre.
            $out[] = ['code' => $rest === $schedule['deposit_cents'] - $this->paid_cents ? 'payment' : 'deposit', 'tone' => $days !== null && $days < 7 ? 'late' : 'warn', 'amount_cents' => $schedule['deposit_cents'] - $this->paid_cents];
        } elseif ($rest) {
            $late = ! $due || Carbon::parse($due)->lt(today());
            $out[] = ['code' => $late ? 'balance_late' : 'balance', 'tone' => $late ? 'late' : 'quiet', 'amount_cents' => $rest, 'date' => $due];
        }
        if ($days !== null && $days < 0) {
            return $out; // en voyage : les passeports et les billets ne sont plus une question
        }

        if ($n = $this->incomplete()->count()) {
            $out[] = ['code' => 'travelers', 'tone' => 'warn', 'count' => $n];
        }
        // Expiré avant le retour : la personne ne part pas. Moins de six mois après : beaucoup de pays la refusent.
        [$expired, $short] = $this->travelers->filter(fn (Traveler $t) => $t->passportExpiresSoon($this->return_on))
            ->partition(fn (Traveler $t) => $t->passport_expires_on->lt($this->return_on));
        foreach ([['passport_expired', 'late', $expired], ['passport', 'warn', $short]] as [$code, $tone, $people]) {
            if ($people->isNotEmpty()) {
                $out[] = ['code' => $code, 'tone' => $tone, 'count' => $people->count(), 'name' => $people->first()->first_name];
            }
        }
        if (DocumentStore::ready() && $days !== null && $days <= self::DOCUMENTS_DAYS) {
            $documents = $this->documents->filter(fn (Document $d) => $d->isForClient());
            if ($documents->isEmpty()) {
                $out[] = ['code' => 'documents_missing', 'tone' => 'warn'];
            } elseif ($left = $documents->whereNull('sent_at')->count()) {
                $out[] = ['code' => 'documents', 'tone' => 'warn', 'count' => $left];
            }
        }

        return $out;
    }

    /**
     * Ce qui compte comme vendu, partout où un chiffre le dit : l'acompte est là et le voyage n'est pas annulé.
     * Un dossier payé dont il manque les noms des voyageurs reste « en attente », mais la vente est faite.
     */
    public function scopeSold(Builder $query): Builder
    {
        return $query->where(fn ($w) => $w
            ->whereIn('trip_files.status', [TripFileStatus::Confirmed, TripFileStatus::Paid, TripFileStatus::Finished])
            ->orWhere(fn ($q) => $q->where('trip_files.status', TripFileStatus::Pending)->where('paid_cents', '>', 0)->whereColumn('paid_cents', '>=', 'deposit_cents'))
            ->orWhere(fn ($q) => $q->where('trip_files.status', '!=', TripFileStatus::Cancelled)->where('payment_unknown', true)));
    }

    /** La même règle que scopeSold(), sur un dossier déjà chargé. */
    public function isSold(): bool
    {
        return $this->status !== TripFileStatus::Cancelled
            && ($this->status !== TripFileStatus::Pending || $this->payment_unknown || ($this->paid_cents > 0 && $this->paid_cents >= $this->deposit_cents));
    }

    /** Il reste quelque chose à payer, et on le sait. */
    public function scopeOwing(Builder $query): Builder
    {
        return $query->where('trip_files.status', '!=', TripFileStatus::Cancelled)->where('payment_unknown', false)->whereColumn('paid_cents', '<', 'total_cents');
    }

    /** Les dossiers où il peut rester quelque chose à faire : le reste n'a pas besoin d'être chargé pour le savoir. */
    public function scopeMayNeedWork(Builder $query): Builder
    {
        return $query->where(fn ($w) => $w
            ->whereIn('status', [TripFileStatus::Pending, TripFileStatus::Confirmed, TripFileStatus::Paid])
            ->orWhere(fn ($q) => $q->where('status', TripFileStatus::Finished)->where('payment_unknown', false)->whereColumn('paid_cents', '<', 'total_cents'))
            ->orWhere(fn ($q) => $q->where('status', TripFileStatus::Cancelled)->where('refund_cents', '>', 0)->whereNull('refunded_on')));
    }

    /** Rentré il y a une semaine à un mois, tout est réglé, et le client n'a pas encore été remercié (RG9). */
    public function scopeToThank(Builder $query): Builder
    {
        return $query->where('trip_files.status', TripFileStatus::Finished)->whereColumn('paid_cents', '>=', 'total_cents')
            ->whereDate('return_on', '<=', today()->subDays(Notices::THANK_AFTER_DAYS))->whereDate('return_on', '>=', today()->subDays(Notices::THANK_UNTIL_DAYS))
            // Déjà rentré quand son fichier a été importé : ce client-là, l'agence l'a déjà revu.
            ->where(fn ($q) => $q->whereNull('trip_files.import_id')->orWhereHas('import', fn ($i) => $i->whereRaw('date(imports.created_at) <= date(trip_files.return_on)')))
            ->whereDoesntHave('messages', fn ($m) => $m->where('template', 'merci'));
    }

    /** Client, voyageur, destination ou référence, dans n'importe quel ordre ; des chiffres seuls cherchent aussi un téléphone. */
    public function scopeSearch(Builder $query, string $term): Builder
    {
        $words = [];
        foreach (preg_split('/\s+/', Contact::searchable($term), -1, PREG_SPLIT_NO_EMPTY) as $word) {
            $like = '%'.addcslashes($word, '%_\\').'%';
            $words[] = fn ($q) => $q->whereRaw("trip_files.search_text like ? escape '\\'", [$like])
                ->orWhereHas('contact', fn ($c) => $c->whereRaw("contacts.search_text like ? escape '\\'", [$like]));
        }

        return $query->where(function ($q) use ($words, $term) {
            $q->where(fn ($all) => collect($words)->each(fn ($w) => $all->where($w)));
            if (Contact::looksLikePhone($term)) {
                $q->orWhereHas('contact', fn ($c) => $c->search($term));
            }
        });
    }

    /**
     * Frais retenus si le client annule aujourd'hui (conditions de vente du site).
     *
     * @return array{days: int|null, percent: int|null, fee_cents: int}
     */
    public function cancellationTerms(): array
    {
        $days = $this->departure_on ? (int) today()->diffInDays($this->departure_on, false) : null;
        if ($days === null || $days > 30) {
            return ['days' => $days, 'percent' => null, 'fee_cents' => 15000];
        }
        $percent = match (true) {
            $days >= 21 => 50,
            $days >= 8 => 70,
            $days >= 2 => 75,
            default => 100,
        };

        return ['days' => $days, 'percent' => $percent, 'fee_cents' => (int) round($this->total_cents * $percent / 100)];
    }

    /** Une place par voyageur annoncé, le client en premier : il ne reste qu'à compléter. */
    public function openSeats(int $count): void
    {
        $c = $this->contact;
        for ($i = 0; $i < max(1, $count); $i++) {
            $this->travelers()->create($i > 0 ? [] : [
                'contact_id' => $c->id, 'first_name' => $c->first_name, 'last_name' => $c->last_name, 'nationality' => $c->nationality, 'special_needs' => $c->preferences['needs'] ?? null, 'is_main' => true,
            ]);
        }
    }

    /** Crée le dossier d'un devis accepté (RG19) : référence, dates, montants et voyageurs attendus. */
    public static function fromAcceptedQuote(Quote $quote): self
    {
        $request = $quote->travelRequest()->with('contact')->firstOrFail();

        $file = static::create([
            'reference' => $quote->reference,
            'quote_id' => $quote->id,
            'travel_request_id' => $request->id,
            'contact_id' => $request->contact_id,
            'apporteur_id' => $request->apporteur_id,
            'owner_id' => $request->owner_id ?? auth()->id(),
            'circuit' => $quote->destination ?? $quote->subject,
            'departure_on' => $quote->departure_on,
            'return_on' => $quote->return_on,
            'currency' => $quote->currency,
            'total_cents' => $quote->total_cents,
        ]);
        $file->openSeats((int) $quote->travelers_count);
        $file->sync();
        ActivityLog::record('trip.created', $file, null, ['reference' => $file->reference]);

        return $file;
    }

    /**
     * Ce que le calendrier change sans personne : les voyages rentrés se terminent (RG21) et les passeports
     * s'effacent (RG14). Appelé à la connexion et à l'ouverture de la liste ; ne fait rien le reste du temps.
     */
    public static function upkeep(): void
    {
        $over = static::query()->where(fn ($q) => $q->whereDate('return_on', '<', today())
            ->orWhere(fn ($w) => $w->whereNull('return_on')->whereNotNull('import_id')->whereDate('departure_on', '<', today()->subDays(self::LONGEST_DAYS))))
            ->where(fn ($q) => $q->where('paid_cents', '>', 0)->orWhere('payment_unknown', true))
            ->whereNotIn('status', [TripFileStatus::Finished, TripFileStatus::Cancelled])->pluck('id');
        foreach ($over as $id) {
            DB::transaction(fn () => static::lockForUpdate()->find($id)?->sync());
        }

        $old = static::query()->whereDate('return_on', '<', today()->subMonths(self::PASSPORT_MONTHS))
            ->where(fn ($q) => $q->whereHas('travelers', fn ($t) => $t->whereNotNull('passport_number')->orWhereNotNull('passport_expires_on'))
                ->orWhereHas('documents', fn ($d) => $d->where('type', Document::PASSPORT)))->get();
        foreach ($old as $file) {
            Traveler::query()->where('trip_file_id', $file->id)->update(['passport_number' => null, 'passport_expires_on' => null]);
            Document::erase(Document::query()->where('trip_file_id', $file->id)->where('type', Document::PASSPORT));
            ActivityLog::record('trip.passports_purged', $file);
        }
        Document::purgeWaiting();
        Document::sweep();
    }
}
