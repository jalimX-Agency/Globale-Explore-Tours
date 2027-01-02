<?php

namespace App\Services;

use App\Enums\QuoteStatus;
use App\Enums\TripFileStatus;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\Document;
use App\Models\Exchange;
use App\Models\NewsletterSubscriber;
use App\Models\Quote;
use App\Models\QuoteLine;
use App\Models\Setting;
use App\Models\SiteMessage;
use App\Models\Task;
use App\Models\Traveler;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\TripPayment;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Les droits d'une personne sur ses données (10.3) et leur durée de conservation (10.4).
 *
 * Rien ne s'efface seul : le CRM montre les fiches gardées assez longtemps, un administrateur décide.
 */
final class PersonalData
{
    /** La tâche « effacer après le retour » : elle ouvre la fiche, pas un message à écrire. */
    public const REMINDER = 'effacement';

    /** Années possibles, la durée de départ en premier. */
    public const CHOICES = ['prospect' => [3, 2], 'client' => [5, 3]];

    /** Pourquoi garder une fiche un an de plus. */
    public const KEEP = ['Nouvel échange récent', 'Litige ou remboursement en cours', 'Voyage en préparation'];

    /** Une dette ou un voyage sans date : on y revient dans un mois. */
    private const LOOK_AGAIN_DAYS = 30;

    // ---- Ce qui retient une fiche ---------------------------------------------------------------------------------

    /** Un voyage qui compte dans les chiffres de l'agence : il reste, sans le nom. */
    public static function sold(Builder $trips): Builder
    {
        return $trips->where(fn ($q) => $q->where('paid_cents', '>', 0)->orWhere('payment_unknown', true)->orWhereHas('commissionLines'));
    }

    /**
     * Ce qui empêche d'effacer aujourd'hui : un voyage à venir, de l'argent dû dans un sens ou dans l'autre.
     *
     * @return list<array{code: string, name: string, date: ?string, amount_cents: int}>
     */
    public static function blocking(Contact $c): array
    {
        return $c->tripFiles()->orderBy('departure_on')->get()->map(function (TripFile $f) {
            $make = fn (string $code, int $cents = 0) => ['code' => $code, 'name' => $f->circuit ?: $f->reference, 'date' => ($f->return_on ?? $f->departure_on)?->toDateString(), 'starts' => $f->departure_on?->toDateString(), 'amount_cents' => $cents];
            if ($f->status === TripFileStatus::Cancelled) {
                return $f->refund_cents > 0 && ! $f->refunded_on ? $make('refund', $f->refund_cents) : null;
            }
            $back = $f->return_on ?? $f->departure_on;
            if ($back === null) {
                return $f->paid_cents > 0 || $f->payment_unknown ? $make('undated', $f->balanceCents()) : null;
            }
            if ($back->gte(today())) {
                return $make('ahead', $f->balanceCents());
            }

            return $f->paid_cents > 0 && $f->balanceCents() > 0 ? $make('owed', $f->balanceCents()) : null;
        })->filter()->values()->all();
    }

    /** Le lendemain du dernier retour, ou dans un mois. */
    public static function remindOn(array $blocking): ?string
    {
        if (! $blocking) {
            return null;
        }
        $ahead = collect($blocking)->where('code', 'ahead');

        return max($ahead->isEmpty() ? '' : Carbon::parse($ahead->max('date'))->addDay()->toDateString(),
            $ahead->count() < count($blocking) ? today()->addDays(self::LOOK_AGAIN_DAYS)->toDateString() : '');
    }

    /** Ce que la fenêtre dit avant d'agir. */
    public static function situation(Contact $c): array
    {
        $blocking = self::blocking($c);
        $sold = self::sold($c->tripFiles()->getQuery())->get();
        $own = self::documents($c);

        return [
            'blocking' => $blocking,
            'remind_on' => self::remindOn($blocking),
            'kept_trips' => $sold->count(),
            'kept_cents' => (int) $sold->sum('total_cents'),
            'documents' => $own->count(),
            'passport' => $own->contains('type', Document::PASSPORT),
            // Des pièces de la comptabilité partent avec le reste : à télécharger avant.
            'papers' => Document::query()->saved()->where(fn ($q) => $q->whereIn('trip_file_id', $sold->modelKeys())->orWhere('contact_id', $c->id))->whereIn('type', [Document::SUPPLIER_INVOICE, 'preuve'])->count(),
        ];
    }

    /** Ses documents à elle : jamais le passeport ni le billet d'un autre voyageur, ni les factures des fournisseurs. */
    private static function documents(Contact $c): Collection
    {
        $first = Contact::searchable($c->first_name ?: $c->last_name);
        // Sur la fiche, seul le nom du document dit à qui est un passeport.
        $named = fn (Document $d) => $d->trip_file_id === null && ($d->holder() === null || preg_match('/\b'.preg_quote($first, '/').'\b/', Contact::searchable($d->holder())) === 1);

        return Document::query()->saved()->where(fn ($q) => $q->whereIn('trip_file_id', $c->tripFiles()->select('id'))->orWhere(fn ($w) => $w->waiting()->where('contact_id', $c->id)))
            ->where('type', '!=', Document::SUPPLIER_INVOICE)->with(['traveler', 'tripFile:id,reference'])->orderBy('id')->get()
            ->filter(fn (Document $d) => $d->traveler ? $d->traveler->is_main || $d->traveler->contact_id === $c->id : $d->type !== Document::PASSPORT || $named($d))->values();
    }

    // ---- Une copie de ses données ---------------------------------------------------------------------------------

    /** Tout ce que le CRM sait de cette personne, en sections : le PDF et le fichier Excel disent la même chose. */
    public static function copy(Contact $c): array
    {
        $requests = $c->travelRequests()->oldest('id')->get();
        $trips = $c->tripFiles()->with(['travelers', 'payments'])->oldest('id')->get();
        $email = $c->email_normalized;
        $newsletter = $email ? NewsletterSubscriber::query()->firstWhere('email', $email) : null;
        $day = fn ($d) => $d?->toDateString();
        $main = fn (Traveler $t) => $t->is_main || $t->contact_id === $c->id;

        $identity = array_filter([
            'Civilité' => $c->civility, 'Prénom' => $c->first_name, 'Nom' => $c->last_name, 'Email' => $c->email, 'Téléphone' => $c->phone, 'WhatsApp' => $c->whatsapp,
            'Adresse' => $c->address, 'Pays' => $c->country, 'Nationalité' => $c->nationality, 'Langue' => ['fr' => 'français', 'en' => 'anglais', 'es' => 'espagnol'][$c->language] ?? $c->language,
            'Date de naissance' => ($own = $trips->flatMap->travelers->last(fn ($t) => $main($t) && ($t->birth_date || $t->passport_number))) ? Wording::date($own->birth_date) : null,
            'Passeport' => $own?->passport_number ? $own->passport_number.($own->passport_expires_on ? ', expire le '.Wording::date($own->passport_expires_on) : '') : null,
            'Besoins particuliers' => $trips->flatMap->travelers->filter($main)->pluck('special_needs')->push($c->preferences['needs'] ?? null)->filter()->unique()->implode(' ; '),
            'Étiquettes' => implode(', ', $c->tags ?? []),
            'Ce que la personne aime' => implode(', ', $c->preferences['types'] ?? []),
            'Destinations souhaitées' => $c->preferences['destinations'] ?? null,
            'Quand partir' => implode(', ', $c->preferences['seasons'] ?? []),
            'Budget par personne' => isset($c->preferences['budget_cents']) ? Wording::money($c->preferences['budget_cents']) : null,
            'Nombre de voyageurs' => $c->preferences['travelers_count'] ?? null,
            'Arrivé par' => $c->source, 'Page du site' => $c->origin_page,
            'Accord donné' => implode(' : ', array_filter([$c->consent_at ? 'le '.Wording::date($c->consent_at) : null, $c->consent_text ? '« '.$c->consent_text.' »' : null])),
            'Offres commerciales' => $c->opted_out ? 'refusées'.($c->opted_out_at ? ' le '.Wording::date($c->opted_out_at) : '') : null,
            'Newsletter' => $newsletter ? ['confirmed' => 'inscription confirmée le ', 'pending' => 'inscription demandée le ', 'unsubscribed' => 'désinscription le '][$newsletter->status()]
                .Wording::date($newsletter->unsubscribed_at ?? $newsletter->confirmed_at ?? $newsletter->asked_at) : null,
            'Fiche créée le' => Wording::date($c->created_at),
        ], fn ($v) => filled($v));

        $exchanges = Exchange::query()->whereIn('id', self::exchanges($c)->select('id'))->oldest('occurred_at')->oldest('id')->get();
        $messages = self::messages($c)->oldest('received_at')->get();
        $sheet = fn (string $key, string $name, array $columns, Collection $rows) => ['key' => $key, 'name' => $name, 'columns' => $columns, 'rows' => $rows->values()->all()];

        return [
            'identity' => $identity,
            'sheets' => array_values(array_filter([
                $sheet('identite', 'Coordonnées', [['Donnée', 'text'], ['Valeur', 'text']], collect($identity)->map(fn ($v, $k) => [$k, $v])),
                $sheet('demandes', 'Demandes', [['Date', 'date'], ['Destination', 'text'], ['Départ souhaité', 'date'], ['Retour souhaité', 'date'], ['Voyageurs', 'number'], ['Budget', 'money'], ['Étape', 'text'], ['Motif', 'text'], ['Notes', 'text']],
                    $requests->map(fn (TravelRequest $r) => [$day($r->created_at), $r->destination, $day($r->desired_start), $day($r->desired_end), $r->travelers_count, $r->budget_cents, $r->stage->label(), $r->lost_reason, $r->notes])),
                $sheet('devis', 'Devis', [['Numéro', 'text'], ['Envoyé le', 'date'], ['Voyage', 'text'], ['Départ', 'date'], ['Retour', 'date'], ['Prix', 'money'], ['État', 'text']],
                    Quote::query()->whereIn('travel_request_id', $requests->modelKeys())->oldest('id')->get()->map(fn (Quote $q) => [$q->reference.($q->version > 1 ? ' V'.$q->version : ''), $day($q->sent_at), $q->subject ?: $q->destination, $day($q->departure_on), $day($q->return_on), $q->total_cents, $q->currentStatus()->label()])),
                $sheet('voyages', 'Voyages', [['Dossier', 'text'], ['Voyage', 'text'], ['Départ', 'date'], ['Retour', 'date'], ['Prix', 'money'], ['Payé', 'money'], ['État', 'text'], ['Voyageurs', 'text'], ['Raison de l\'annulation', 'text']],
                    $trips->map(fn (TripFile $f) => [$f->reference, $f->circuit, $day($f->departure_on), $day($f->return_on), $f->total_cents, $f->payment_unknown ? null : $f->paid_cents, $f->status->label(), $f->travelers->map(fn ($t) => $t->name())->filter()->implode(', '), $f->cancel_reason])),
                $sheet('paiements', 'Paiements', [['Date', 'date'], ['Dossier', 'text'], ['Montant', 'money'], ['Moyen', 'text'], ['Note', 'text']],
                    $trips->flatMap(fn (TripFile $f) => $f->payments->map(fn (TripPayment $p) => [$day($p->received_on), $f->reference, $p->amount_cents, $p->method, $p->note]))),
                $sheet('echanges', 'Emails et notes', [['Date', 'date'], ['Type', 'text'], ['Sujet', 'text'], ['Texte', 'text']],
                    $exchanges->map(fn (Exchange $e) => [$day($e->occurred_at), ['note' => 'Note de l\'équipe', 'appel' => 'Appel', 'email' => 'Email', 'whatsapp' => 'WhatsApp', 'message' => 'Message'][$e->channel] ?? $e->channel, $e->subject, $e->body])
                        ->concat($messages->map(fn (SiteMessage $m) => [$day($m->received_at), 'Message reçu par le site', $m->subject, $m->message]))
                        ->concat(Task::query()->whereMorphedTo('taskable', $c)->where('origin', Task::TYPED)->where('status', '!=', Task::REMOVED)->get()->map(fn (Task $t) => [$day($t->created_at), 'Tâche de l\'équipe', $t->title, null]))->sortBy(fn ($r) => $r[0])),
            ], fn ($s) => $s['rows'] !== [])),
            'documents' => self::documents($c)->map(fn (Document $d) => ['id' => $d->id, 'trip_file_id' => $d->trip_file_id, 'name' => trim($d->tripFile?->reference.' '.$d->filename())])->all(),
            'durations' => self::durations(),
        ];
    }

    private static function exchanges(Contact $c): Builder
    {
        return Exchange::query()->where(fn ($q) => $q->whereMorphedTo('exchangeable', $c)
            ->orWhere(fn ($w) => $w->where('exchangeable_type', (new TravelRequest)->getMorphClass())->whereIn('exchangeable_id', $c->travelRequests()->select('id')))
            ->orWhereIn('travel_request_id', $c->travelRequests()->select('id'))->orWhereIn('trip_file_id', $c->tripFiles()->select('id')));
    }

    /** Aussi ceux que personne n'a reliés à la fiche : la même adresse est la même personne. */
    private static function messages(Contact $c): Builder
    {
        return SiteMessage::query()->where(fn ($q) => $q->where('contact_id', $c->id)->orWhereIn('travel_request_id', $c->travelRequests()->select('id'))
            ->when($c->email_normalized, fn ($w, $email) => $w->orWhere(fn ($x) => $x->whereNull('contact_id')->whereNull('travel_request_id')->whereRaw('lower(email) = ?', [$email]))));
    }

    // ---- Ne plus recevoir d'offres --------------------------------------------------------------------------------

    public static function offers(Contact $c, bool $refused): void
    {
        if ($c->opted_out === $refused) {
            return;
        }
        $c->forceFill(['opted_out' => $refused, 'opted_out_at' => $refused ? now() : null])->save();
        if ($refused && $c->email_normalized) {
            NewsletterSubscriber::query()->firstWhere('email', $c->email_normalized)?->unsubscribe();
        }
        ActivityLog::record($refused ? 'contact.offers_refused' : 'contact.offers_allowed', $c);
    }

    // ---- L'effacement ---------------------------------------------------------------------------------------------

    /** Demandé, mais le voyage d'abord : un rappel pour la personne qui a répondu. */
    public static function later(Contact $c, User $by): string
    {
        $day = self::remindOn(self::blocking($c)) ?? abort(422, 'Ces données peuvent être effacées dès maintenant.');
        self::forgetReminder($c);
        Task::create(['title' => 'Effacer les données de '.Notices::name($c), 'due_at' => $day.' 09:00', 'owner_id' => $by->id, 'origin' => self::REMINDER,
            'taskable_type' => $c->getMorphClass(), 'taskable_id' => $c->id]);
        $c->forceFill(['erasure_asked_at' => $c->erasure_asked_at ?? now()])->save();
        ActivityLog::record('contact.erasure_asked', $c, null, ['until' => $day]);

        return $day;
    }

    /** La personne a changé d'avis. */
    public static function notLater(Contact $c): void
    {
        self::forgetReminder($c);
        $c->forceFill(['erasure_asked_at' => null])->save();
    }

    private static function forgetReminder(Contact $c): void
    {
        Task::query()->whereMorphedTo('taskable', $c)->where('origin', self::REMINDER)->delete();
    }

    /** Ce que la fiche affiche tant que la demande attend. */
    public static function waiting(Contact $c): ?array
    {
        return $c->erasure_asked_at ? [
            'asked_at' => $c->erasure_asked_at->toIso8601String(),
            'remind_on' => Task::query()->whereMorphedTo('taskable', $c)->where('origin', self::REMINDER)->where('status', 'a_faire')->min('due_at'),
            'possible' => self::blocking($c) === [],
        ] : null;
    }

    /**
     * Sans voyage vendu, tout part. Sinon la fiche reste avec ses voyages et ses montants, et plus personne derrière.
     *
     * @param  'demande'|'delai'  $why
     * @return 'erased'|'anonymized'
     */
    public static function erase(Contact $c, string $why): string
    {
        return DB::transaction(function () use ($c, $why) {
            $c = Contact::query()->lockForUpdate()->findOrFail($c->id);
            abort_if($c->anonymized_at !== null, 422, 'Ces données sont déjà effacées.');
            abort_if(self::blocking($c) !== [], 409, 'Un voyage ou un paiement est encore en cours : effacez après.');
            $c->email_normalized && NewsletterSubscriber::query()->where('email', $c->email_normalized)->delete();

            if (! self::sold($c->tripFiles()->getQuery())->exists()) {
                self::wipe($c, 'contact.erased', ['why' => $why]);

                return 'erased';
            }
            self::strip($c);
            ActivityLog::record('contact.anonymized', $c, null, ['why' => $why]);

            return 'anonymized';
        });
    }

    /** La fiche et tout ce qui va avec, demandes, devis et dossiers compris. À appeler dans une transaction, sans paiement enregistré. */
    public static function wipe(Contact $c, string $action, ?array $after = null): void
    {
        $requests = $c->travelRequests()->pluck('id');
        foreach ($c->tripFiles()->get() as $file) {
            self::dropTrip($file);
        }
        self::dropQuotes(Quote::query()->whereIn('travel_request_id', $requests)->get());
        self::exchanges($c)->delete();
        self::dropTasks($c, $requests);
        // Les messages du site portent ses coordonnées : ils partent avec la fiche.
        self::messages($c)->delete();
        Document::erase(Document::query()->where('contact_id', $c->id));
        $c->delete(); // les demandes suivent (cascade)
        ActivityLog::record($action, $c, null, $after);
        ActivityLog::forget(TravelRequest::class, $requests);
        ActivityLog::forget(Contact::class, [$c->id]);
    }

    /** `again` : un retour à une ancienne copie a ramené son nom ; le journal l'a déjà dit. */
    public static function strip(Contact $c, bool $again = false): void
    {
        $trips = self::sold($c->tripFiles()->getQuery())->with('quote')->get();
        $keep = $trips->pluck('travel_request_id')->concat($trips->map(fn ($f) => $f->quote?->travel_request_id))->filter()->unique();
        $requests = $c->travelRequests()->get();
        // Un titre comme « Famille Durand au Japon » dit encore qui c'est.
        $named = fn (?string $text) => filled($text) && collect([$c->last_name, $c->first_name])->map(fn ($n) => Contact::searchable($n))
            ->contains(fn ($n) => mb_strlen($n) > 2 && preg_match('/\b'.preg_quote($n, '/').'\b/', Contact::searchable($text)) === 1);
        $neutral = fn (?string ...$texts) => collect($texts)->first(fn ($t) => filled($t) && ! $named($t)) ?? 'Voyage';

        self::messages($c)->delete();
        self::exchanges($c)->delete();
        self::dropTasks($c, $requests->modelKeys());
        foreach ($c->tripFiles()->whereKeyNot($trips->modelKeys())->get() as $file) {
            self::dropTrip($file, $again);
        }
        self::dropQuotes(Quote::query()->whereIn('travel_request_id', $requests->modelKeys())->whereKeyNot($trips->pluck('quote_id')->filter()->all())->get(), $again);

        foreach ($trips as $f) {
            $place = $requests->firstWhere('id', $f->travel_request_id)?->destination;
            $f->circuit = $neutral($f->circuit, $f->quote?->destination, $place);
            $f->forceFill(['cancel_reason' => null])->save();
            Traveler::query()->where('trip_file_id', $f->id)->update(array_fill_keys(['contact_id', 'first_name', 'last_name', 'birth_date', 'nationality', 'passport_number', 'passport_expires_on', 'special_needs'], null));
            TripPayment::query()->where('trip_file_id', $f->id)->update(['note' => null]);
            Document::erase(Document::query()->where('trip_file_id', $f->id));
            Task::query()->whereMorphedTo('taskable', $f)->delete();
            if ($q = $f->quote) {
                // Un devis envoyé est figé (RG15) : seul l'effacement d'une personne passe outre, et seulement pour retirer.
                DB::table('quotes')->where('id', $q->id)->update(['client_name' => null, 'client_address' => null, 'program' => null, 'conditions' => null, 'refusal_reason' => null,
                    'subject' => $neutral($q->subject, $f->circuit), 'destination' => $q->destination ? $neutral($q->destination) : null]);
                QuoteLine::query()->where('quote_id', $q->id)->delete();
                $q->lines()->create(['label' => 'Voyage', 'quantity' => 1, 'unit_price_cents' => $q->total_cents, 'position' => 0]);
            }
            $f->setRelation('travelers', $f->travelers()->get())->derive();
            $f->save();
        }
        Document::erase(Document::query()->where('contact_id', $c->id));
        foreach ($requests as $r) {
            $keep->contains($r->id)
                ? $r->forceFill(['notes' => null, 'lost_reason' => null, 'next_follow_up_at' => null, 'external_uid' => null, 'destination' => $r->destination ? $neutral($r->destination) : null])->save()
                : $r->delete();
        }

        $c->forceFill(array_fill_keys(['civility', 'first_name', 'email', 'phone', 'whatsapp', 'address', 'nationality', 'origin_page', 'consent_at', 'consent_channel', 'consent_text', 'tags', 'preferences', 'erasure_asked_at', 'keep_until', 'opted_out_at'], null)
            + ['last_name' => 'Client anonymisé n° '.$c->id, 'opted_out' => true, 'anonymized_at' => $c->anonymized_at ?? now(), 'archived_at' => $c->archived_at ?? now()])->save();

        ActivityLog::forget(Contact::class, [$c->id]);
        ActivityLog::forget(TravelRequest::class, $requests->modelKeys());
        ActivityLog::forget(Quote::class, $trips->pluck('quote_id')->filter());
        ActivityLog::forget(TripFile::class, $trips->modelKeys());
    }

    /** Un voyage entier : ses dossiers, ses devis, sa demande. La fiche du client et ses échanges restent. À appeler dans une transaction, sans paiement enregistré. */
    public static function dropVoyage(?TravelRequest $request, Collection $files): void
    {
        foreach ($files as $file) {
            self::dropTrip($file);
        }
        if (! $request) {
            return;
        }
        self::dropQuotes($request->quotes()->get());
        Task::query()->whereMorphedTo('taskable', $request)->delete();
        $request->delete();
        ActivityLog::record('request.deleted', $request);
        ActivityLog::forget(TravelRequest::class, [$request->id]);
    }

    private static function dropTrip(TripFile $file, bool $quiet = false): void
    {
        $quiet || ActivityLog::record('trip.deleted', $file, null, ['reference' => $file->reference]);
        $file->delete();
        ActivityLog::forget(TripFile::class, [$file->id]);
    }

    private static function dropQuotes(Collection $quotes, bool $quiet = false): void
    {
        foreach ($quotes as $q) {
            // Un numéro déjà chez un client ne doit pas resservir : le journal le retient (ReferenceGenerator).
            $quiet || ActivityLog::record($q->status === QuoteStatus::Draft ? 'quote.deleted' : 'quote.erased', $q, null, $q->only(['reference', 'version', 'total_cents']));
            $q->delete();
            ActivityLog::forget(Quote::class, [$q->id]);
        }
    }

    private static function dropTasks(Contact $c, iterable $requests): void
    {
        Task::query()->where(fn ($q) => $q->whereMorphedTo('taskable', $c)
            ->orWhere(fn ($w) => $w->where('taskable_type', (new TravelRequest)->getMorphClass())->whereIn('taskable_id', $requests)))->delete();
    }

    // ---- Les fiches gardées assez longtemps -------------------------------------------------------------------------

    /** @return array{prospect: int, client: int} en années */
    public static function durations(): array
    {
        $said = Setting::query()->whereIn('key', ['retention_prospect', 'retention_client'])->pluck('value', 'key');

        return array_combine(array_keys(self::CHOICES), array_map(fn ($kind) => (int) ($said["retention_$kind"] ?? 0) ?: self::CHOICES[$kind][0], array_keys(self::CHOICES)));
    }

    /**
     * Un prospect : ses derniers mots datent de trop longtemps. Un client : le retour de son dernier voyage aussi.
     * Une note de l'équipe n'est pas un échange. Ce qui bloque un effacement (voyage à venir, argent dû) n'est pas proposé.
     */
    public static function due(): Builder
    {
        ['prospect' => $p, 'client' => $c] = self::durations();
        $quiet = today()->subYears($p);
        $back = 'date(coalesce(return_on, departure_on, trip_files.created_at))';

        return Contact::query()->whereNull('anonymized_at')->where(fn ($q) => $q->whereNull('keep_until')->orWhereDate('keep_until', '<=', today()))
            ->whereDoesntHave('travelRequests', fn ($r) => $r->where('created_at', '>=', $quiet))
            ->whereNotExists(fn ($q) => $q->from('exchanges')->where('exchangeable_type', (new Contact)->getMorphClass())->whereColumn('exchangeable_id', 'contacts.id')->where('channel', '!=', 'note')->where('occurred_at', '>=', $quiet))
            ->whereNotExists(fn ($q) => $q->from('site_messages')->whereColumn('contact_id', 'contacts.id')->where('received_at', '>=', $quiet))
            ->whereDoesntHave('tripFiles', fn ($f) => $f->where(fn ($w) => $w
                ->where(fn ($x) => $x->where('status', '!=', TripFileStatus::Cancelled)->where(fn ($y) => $y->whereDate('return_on', '>=', today())->orWhereDate('departure_on', '>=', today())
                    ->orWhere(fn ($z) => $z->whereNull('return_on')->whereNull('departure_on')->where(fn ($s) => $s->where('paid_cents', '>', 0)->orWhere('payment_unknown', true)))
                    ->orWhere(fn ($z) => $z->where('payment_unknown', false)->where('paid_cents', '>', 0)->whereColumn('paid_cents', '<', 'total_cents'))))
                ->orWhere(fn ($x) => $x->where('status', TripFileStatus::Cancelled)->where('refund_cents', '>', 0)->whereNull('refunded_on'))))
            ->where(fn ($q) => $q
                ->where(fn ($w) => $w->whereHas('tripFiles', fn ($f) => self::sold($f))->whereDoesntHave('tripFiles', fn ($f) => self::sold($f)->whereRaw("$back >= ?", [today()->subYears($c)->toDateString()])))
                ->orWhere(fn ($w) => $w->whereDoesntHave('tripFiles', fn ($f) => self::sold($f))->where('created_at', '<', $quiet)));
    }

    /** @param  Collection<int, Contact>  $people */
    public static function reasons(Collection $people): array
    {
        $ids = $people->pluck('id');
        $trips = self::sold(TripFile::query()->whereIn('contact_id', $ids))->get()->groupBy('contact_id');
        $last = fn ($query, string $key, string $at) => $query->whereIn($key, $ids)->selectRaw("$key as who, max($at) as last")->groupBy($key)->pluck('last', 'who');
        $spoke = [
            $last(DB::table('exchanges')->where('exchangeable_type', (new Contact)->getMorphClass())->where('channel', '!=', 'note'), 'exchangeable_id', 'occurred_at'),
            $last(DB::table('travel_requests'), 'contact_id', 'created_at'), $last(DB::table('site_messages'), 'contact_id', 'received_at'),
        ];
        $years = self::durations();

        return $people->map(function (Contact $c) use ($trips, $spoke, $years) {
            $of = $trips->get($c->id);

            return [
                'id' => $c->id, 'name' => $c->fullName(), 'reach' => $c->email ?: $c->phone, 'client' => $of !== null, 'years' => $years[$of ? 'client' : 'prospect'],
                'since' => $of ? $of->map(fn (TripFile $f) => ($f->return_on ?? $f->departure_on ?? $f->created_at)->toDateString())->max()
                    : substr(max([(string) $c->created_at, ...array_map(fn ($s) => (string) ($s[$c->id] ?? ''), $spoke)]), 0, 10),
            ];
        })->values()->all();
    }

    /** @param list<int> $ids */
    public static function keep(array $ids, string $why): int
    {
        $until = today()->addYear();

        return DB::transaction(function () use ($ids, $why, $until) {
            $people = Contact::query()->whereKey($ids)->whereNull('anonymized_at')->get();
            foreach ($people as $c) {
                $c->forceFill(['keep_until' => $until])->save();
                ActivityLog::record('contact.kept', $c, null, ['reason' => $why, 'until' => $until->toDateString()]);
            }

            return $people->count();
        });
    }

    /** La preuve des réponses données, sur douze mois. */
    public static function handled(int $limit = 100): array
    {
        $done = ['contact.exported', 'contact.offers_refused', 'contact.erased', 'contact.anonymized', 'contact.kept'];
        $logs = ActivityLog::query()->whereIn('action', $done)->where('created_at', '>=', now()->subMonths(ActivityLog::MONTHS))->latest('id');
        $shown = (clone $logs)->limit($limit)->get();
        $people = Contact::query()->findMany($shown->pluck('subject_id'))->keyBy('id');
        $by = User::query()->findMany($shown->pluck('user_id')->filter()->unique())->pluck('name', 'id');

        return ['total' => $logs->count(), 'data' => $shown->map(fn (ActivityLog $l) => [
            'id' => $l->id, 'what' => substr($l->action, 8), 'why' => $l->after['why'] ?? $l->after['reason'] ?? null, 'until' => $l->after['until'] ?? null,
            'contact_id' => $people->has($l->subject_id) ? (int) $l->subject_id : null, 'name' => $people->has($l->subject_id) ? Notices::name($people[$l->subject_id]) : null,
            'at' => $l->created_at->toIso8601String(), 'by' => $by[$l->user_id] ?? null,
        ])->all()];
    }
}
