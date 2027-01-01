<?php

namespace App\Http\Controllers\Api;

use App\Enums\ContactSource;
use App\Enums\QuoteStatus;
use App\Enums\RequestStage;
use App\Enums\TripFileStatus;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Exchange;
use App\Models\Quote;
use App\Models\SiteMessage;
use App\Models\Task;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class ContactController extends Controller
{
    public static function payload(Contact $c): array
    {
        return [
            'id' => $c->id,
            'civility' => $c->civility,
            'first_name' => $c->first_name,
            'last_name' => $c->last_name,
            'email' => $c->email,
            'phone' => $c->phone,
            'whatsapp' => $c->whatsapp,
            'address' => $c->address,
            'country' => $c->country,
            'nationality' => $c->nationality,
            'language' => $c->language,
            'source' => $c->source,
            'apporteur_id' => $c->apporteur_id,
            'tags' => $c->tags ?? [],
            'archived' => $c->archived_at !== null,
            'created_at' => $c->created_at?->toIso8601String(),
        ];
    }

    public function index(Request $request)
    {
        $this->authorize('viewAny', Contact::class);
        $q = trim((string) $request->query('q', ''));

        $filter = (string) $request->query('filter', '');
        $closed = ['gagne', 'perdu'];
        $scopes = [
            'prospects' => fn ($b) => $b->whereHas('travelRequests', fn ($r) => $r->whereNotIn('stage', $closed))
                ->whereNotIn('id', Contact::query()->clients()->select('id')),
            'clients' => fn ($b) => $b->clients(),
            // RG8 : un prospect actif sans prochaine relance.
            'sans_relance' => fn ($b) => $b->whereHas('travelRequests', fn ($r) => $r->missingFollowUp()),
            // À appeler : une relance due aujourd'hui ou en retard.
            'a_relancer' => fn ($b) => $b->whereHas('travelRequests', fn ($r) => $r->whereNotIn('stage', $closed)
                ->where('next_follow_up_at', '<=', now()->endOfDay())),
        ];

        $all = Contact::query()->visibleTo($request->user())->broughtBy($request->user(), $request->query('apporteur'))->when($q !== '', fn ($b) => $b->search($q));
        $base = (clone $all)->whereNull('archived_at');
        $isAdmin = $request->user()->isAdmin();
        $archives = $filter === 'archives' && $isAdmin;

        $counts = ['all' => (clone $base)->count()];
        foreach ($scopes as $key => $scope) {
            $counts[$key] = $scope(clone $base)->count();
        }

        $counts['archives'] = $isAdmin ? (clone $all)->whereNotNull('archived_at')->count() : 0;

        $list = match (true) {
            $archives => (clone $all)->whereNotNull('archived_at'),
            isset($scopes[$filter]) => $scopes[$filter](clone $base),
            default => clone $base,
        };
        if ($filter === 'a_relancer') {
            // Le plus en retard d'abord.
            $list->orderBy(TravelRequest::query()->selectRaw('min(next_follow_up_at)')
                ->whereColumn('contact_id', 'contacts.id')->whereNotIn('stage', $closed));
        }

        $page = $list
            ->with(['travelRequests' => fn ($r) => $r->latest()])
            ->latest('id')->paginate(25);
        $clients = Contact::query()->whereKey($page->getCollection()->modelKeys())->clients()->pluck('id')->flip();

        return [
            'data' => $page->getCollection()->map(function (Contact $c) use ($clients) {
                // La demande la plus urgente : celle qu'il faut relancer en premier.
                $open = $c->travelRequests->filter(fn ($r) => $r->stage->isActive())
                    ->sortBy(fn ($r) => $r->next_follow_up_at?->getTimestamp() ?? 0)->first();

                return self::payload($c) + [
                    'state' => $clients->has($c->id) ? 'client' : ($open ? 'prospect' : 'contact'),
                    'stage' => $open?->stage->value,
                    'stage_label' => $open?->stage->label(),
                    'destination' => $open?->destination,
                    'request_id' => $open?->id,
                    'next_follow_up_at' => $open?->next_follow_up_at?->toIso8601String(),
                ];
            })->values(),
            'meta' => ['page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(), 'counts' => $counts, 'apporteur' => Apporteur::chosen($request->user(), $request->query('apporteur'))],
        ];
    }

    public function store(Request $request)
    {
        $this->authorize('create', Contact::class);
        $user = $request->user();
        $data = $request->validate([
            'civility' => ['nullable', 'string', 'max:10'],
            'first_name' => ['nullable', 'string', 'max:255'],
            'last_name' => ['required', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            'whatsapp' => ['nullable', 'string', 'max:40'],
            'address' => ['nullable', 'string', 'max:500'],
            'country' => ['nullable', 'string', 'max:100'],
            'nationality' => ['nullable', 'string', 'max:100'],
            'language' => ['nullable', Rule::in(['fr', 'en', 'es'])],
            'source' => ['nullable', Rule::enum(ContactSource::class)],
            'apporteur_id' => ['nullable', 'exists:apporteurs,id'],
            'force' => ['nullable', 'boolean'],
        ]);

        if (blank($data['email'] ?? null) && blank($data['phone'] ?? null)) {
            return response()->json(['message' => 'Un email ou un téléphone est obligatoire.'], 422);
        }

        // Doublon : l'apporteur est averti sans voir la fiche ; seul un administrateur arbitre (3.3).
        $dup = Contact::findDuplicate($data['email'] ?? null, $data['phone'] ?? null);
        if ($dup && ! ($user->isAdmin() && ($data['force'] ?? false))) {
            return response()->json([
                'message' => $dup->archived_at
                    ? 'Une fiche archivée utilise déjà cet email ou ce téléphone : restaurez-la.'
                    : 'Un contact existe déjà avec cet email ou ce téléphone.',
                'duplicate' => true,
                'duplicate_id' => $user->isAdmin() ? $dup->id : null,
                'duplicate_name' => $user->isAdmin() ? $dup->fullName() : null,
                'duplicate_archived' => $dup->archived_at !== null,
            ], 409);
        }

        unset($data['force']);
        // Un apporteur est toujours le propriétaire de ce qu'il crée ; l'attribution est réservée aux administrateurs.
        $data['apporteur_id'] = $user->isAdmin() ? ($data['apporteur_id'] ?? null) : $user->apporteur?->id;
        $data['source'] = $user->isAdmin() ? ($data['source'] ?? ContactSource::Other->value) : ContactSource::Apporteur->value;
        $data['created_by'] = $data['updated_by'] = $user->id;

        $contact = Contact::create($data);
        ActivityLog::record('contact.created', $contact, null, ['id' => $contact->id]);

        return response()->json(self::payload($contact), 201);
    }

    public function show(Request $request, Contact $contact)
    {
        $this->authorize('view', $contact);
        $contact->load(['travelRequests' => fn ($r) => $r->latest(), 'travelRequests.quotes' => fn ($q) => $q->latest('version'), 'tripFiles' => fn ($f) => $f->latest('id'), 'tripFiles.travelers', 'tripFiles.quote']);

        $written = Exchange::query()->whereIn('travel_request_id', $contact->travelRequests->modelKeys())->where('template', 'relance')->oldest('id')->get()->keyBy('travel_request_id');

        return self::payload($contact) + [
            'state' => $contact->state(),
            'requests' => $contact->travelRequests->map(fn ($r) => TravelRequestController::payload($r) + [
                'quotes' => $r->quotes->map(fn (Quote $q) => QuoteController::summary($q))->values(),
                'last_message' => $written->get($r->id)?->brief(),
            ])->values(),
            'trip_files' => $contact->tripFiles->map(fn (TripFile $f) => TripFileController::summary($f) + TripFileController::written($f, $contact->archived_at === null))->values(),
            'history' => self::history($contact),
        ] + ($request->user()->isAdmin() ? ['brought_by' => self::broughtBy($contact)] : []); // le champ n'existe pas pour un apporteur
    }

    /** Qui a apporté ce client, qui peut le reprendre, et les voyages vendus dont la commission peut encore changer de main. */
    private static function broughtBy(Contact $contact): array
    {
        $people = Apporteur::query()->orderBy('name')->get();
        $shape = fn (?Apporteur $a) => $a?->only(['id', 'name', 'active', 'commission_rate_bp']);

        return [
            'now' => $shape($people->find($contact->apporteur_id)),
            'choices' => $people->where('active', true)->map($shape)->values(),
            'trips' => self::movable($contact)->map(fn (TripFile $f) => [
                'id' => $f->id, 'destination' => $f->circuit, 'departure_on' => $f->departure_on?->toDateString(), 'total_cents' => $f->total_cents,
                'apporteur_id' => $f->apporteur_id, 'apporteur_name' => $people->find($f->apporteur_id)?->name,
            ])->values(),
        ];
    }

    /** Une commission déjà versée reste à qui l'a reçue. */
    private static function movable(Contact $contact)
    {
        return $contact->tripFiles()->whereNot('status', TripFileStatus::Cancelled)->whereDoesntHave('commissionLines')->latest('id')->get();
    }

    /** L'attribution d'un client (RG5). Ses demandes en cours suivent ; chaque voyage vendu ne suit que si on le demande. */
    public function attribute(Request $request, Contact $contact)
    {
        abort_unless($request->user()->isAdmin(), 403, 'Seule la direction attribue un client.');
        $data = $request->validate([
            'apporteur_id' => ['nullable', 'integer', Rule::exists('apporteurs', 'id')->where('active', true)],
            'trip_ids' => ['array'],
            'trip_ids.*' => ['integer'],
        ], ['apporteur_id.exists' => 'Cette personne n\'est plus active : choisissez quelqu\'un d\'autre.']);
        $to = $data['apporteur_id'] ?? null;

        DB::transaction(function () use ($contact, $data, $to) {
            $before = $contact->apporteur_id;
            $contact->update(['apporteur_id' => $to, 'updated_by' => auth()->id()]);
            $contact->travelRequests()->whereNotIn('stage', [RequestStage::Won->value, RequestStage::Lost->value])->update(['apporteur_id' => $to]);
            $trips = self::movable($contact)->whereIn('id', $data['trip_ids'] ?? [])->each(fn (TripFile $f) => $f->update(['apporteur_id' => $to]));
            if ($before !== $to || $trips->isNotEmpty()) {
                ActivityLog::record('contact.attributed', $contact, ['apporteur_id' => $before], ['apporteur_id' => $to, 'name' => $to ? Apporteur::find($to)->name : null, 'trips' => $trips->modelKeys()]);
            }
        });

        return $this->show($request, $contact->fresh());
    }

    /**
     * Activité de la fiche et de ses demandes. Volontairement réduite (qui, quoi, quand, étapes) :
     * les valeurs avant/après et les adresses IP du journal ne sortent pas de l'API.
     */
    private static function history(Contact $contact): array
    {
        $contactType = $contact->getMorphClass();
        $requestType = (new TravelRequest)->getMorphClass();
        $quoteLabels = [
            'quote.created' => 'Devis %s préparé', 'quote.version' => 'Devis %s préparé', 'quote.marked_sent' => 'Devis %s marqué comme envoyé',
            'quote.accepted' => 'Devis %s accepté', 'quote.refused' => 'Devis %s refusé',
        ]; // l'envoi par email est déjà un échange, et chaque enregistrement d'un brouillon n'apprend rien

        // Le détail d'un voyage se lit dans son dossier ; ici, ce qui compte pour la relation avec le client.
        $tripActions = ['trip.status', 'trip.cancelled', 'trip.resumed', 'trip.refunded', 'trip.refund_undone', 'payment.added'];

        $logs = ActivityLog::query()
            ->where(fn ($q) => $q
                ->where(fn ($w) => $w->where('subject_type', $contactType)->where('subject_id', $contact->id))
                ->orWhere(fn ($w) => $w->where('subject_type', $requestType)->whereIn('subject_id', $contact->travelRequests->pluck('id')))
                ->orWhere(fn ($w) => $w->where('subject_type', (new Quote)->getMorphClass())->whereIn('action', array_keys($quoteLabels))
                    ->whereIn('subject_id', $contact->travelRequests->flatMap->quotes->pluck('id')))
                ->orWhere(fn ($w) => $w->where('subject_type', (new TripFile)->getMorphClass())->whereIn('action', $tripActions)
                    ->whereIn('subject_id', $contact->tripFiles->pluck('id'))))
            ->latest('id')->limit(60)->get();
        $names = User::query()->whereIn('id', $logs->pluck('user_id')->filter()->unique())->pluck('name', 'id');

        $exchanges = Exchange::query()->whereMorphedTo('exchangeable', $contact)->latest('id')->limit(60)->get();
        $names = $names->union(User::query()->whereIn('id', $exchanges->pluck('user_id')->filter())->pluck('name', 'id'));

        // De quel voyage parle chaque ligne : un client en a souvent plusieurs.
        $trips = $contact->travelRequests->pluck('destination', 'id');
        $ofQuote = $contact->travelRequests->flatMap->quotes->pluck('travel_request_id', 'id');
        $files = $contact->tripFiles->pluck('circuit', 'id');
        $about = fn (ActivityLog $l) => match ($l->subject_type) {
            $requestType => $trips[$l->subject_id] ?? null,
            (new Quote)->getMorphClass() => $trips[$ofQuote[$l->subject_id] ?? 0] ?? null,
            (new TripFile)->getMorphClass() => $files[$l->subject_id] ?? null,
            default => null,
        };

        $notes = $exchanges->map(fn (Exchange $e) => [
            'id' => 'e'.$e->id,
            'action' => 'exchange',
            'by' => $names[$e->user_id] ?? null,
            'at' => $e->occurred_at->toIso8601String(),
            'from' => null,
            'to' => null,
            'label' => $e->subject,
            'note' => $e->template ? null : $e->body,
            'message' => $e->template ? $e->body : null,
            'about' => $files[$e->trip_file_id ?? 0] ?? $trips[$e->travel_request_id ?? 0] ?? null,
        ])->toBase();

        return $logs->toBase()->map(fn (ActivityLog $l) => [
            'id' => $l->id,
            'action' => $l->action,
            'by' => $names[$l->user_id] ?? null,
            'at' => $l->created_at?->toIso8601String(),
            'from' => $l->action === 'request.stage' ? RequestStage::tryFrom($l->before['stage'] ?? '')?->label() : null,
            'to' => $l->action === 'request.stage' ? RequestStage::tryFrom($l->after['stage'] ?? '')?->label() : null,
            'label' => match (true) {
                $l->action === 'contact.attributed' => filled($l->after['name'] ?? null) ? 'Client confié à '.$l->after['name'] : 'Client repris par l\'agence',
                isset($quoteLabels[$l->action]) => sprintf($quoteLabels[$l->action], $l->after['name'] ?? ''),
                default => TripFileController::label($l),
            },
            'note' => $l->action === 'trip.cancelled' ? null : ($l->after['reason'] ?? null),
            'about' => $about($l),
        ])->concat($notes)->sortByDesc(fn ($h) => strtotime($h['at'] ?? '') ?: 0)->take(80)->values()->all();
    }

    /** « Que s'est-il passé ? » : le compte rendu et la prochaine relance, en une fois. */
    public function exchange(Request $request, Contact $contact)
    {
        $this->authorize('update', $contact);
        $outcomes = ['abouti' => ['appel', 'Appel abouti'], 'sans_reponse' => ['appel', 'Pas de réponse'], 'message' => ['message', 'Message envoyé'], 'note' => ['note', 'Note']];
        $data = $request->validate([
            'outcome' => ['nullable', Rule::in(array_keys($outcomes))],
            'body' => ['nullable', 'string', 'max:2000'],
            'request_id' => ['nullable', 'integer'],
            'next_follow_up_at' => ['nullable', 'date'],
        ]);
        $outcome = $data['outcome'] ?? (filled($data['body'] ?? null) ? 'note' : null);
        $next = $data['next_follow_up_at'] ?? null;
        $travelRequest = $contact->travelRequests()->find($data['request_id'] ?? 0);
        if (! $outcome && ! ($next && $travelRequest)) {
            return response()->json(['message' => 'Choisissez un résultat, écrivez une note ou une date de relance.'], 422);
        }
        if ($travelRequest) {
            $this->authorize('update', $travelRequest);
        }

        DB::transaction(function () use ($contact, $request, $outcomes, $outcome, $data, $travelRequest, $next) {
            if ($outcome) {
                [$channel, $label] = $outcomes[$outcome];
                Exchange::create([
                    'channel' => $channel, 'subject' => $label, 'body' => $data['body'] ?? null, 'occurred_at' => now(),
                    'exchangeable_type' => $contact->getMorphClass(), 'exchangeable_id' => $contact->id, 'user_id' => $request->user()->id,
                    'travel_request_id' => $travelRequest?->id,
                ]);
                match ($outcome) {
                    'abouti' => $travelRequest?->touched(RequestStage::InDiscussion),
                    'sans_reponse', 'message' => $travelRequest?->touched(RequestStage::ToContact),
                    default => null,
                };
                $contact->forceFill(['last_activity_at' => now()])->save();
            }
            if ($travelRequest && $next) {
                $before = $travelRequest->only('next_follow_up_at');
                $travelRequest->update(['next_follow_up_at' => $next]);
                ActivityLog::record('request.updated', $travelRequest, $before, $travelRequest->only('next_follow_up_at'));
            }
        });

        return response()->noContent();
    }

    /** Actions sur une sélection de fiches : relance, archivage, restauration, suppression définitive. */
    public function bulk(Request $request)
    {
        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:200'],
            'ids.*' => ['integer'],
            'action' => ['required', Rule::in(['follow_up', 'archive', 'restore', 'delete'])],
            'next_follow_up_at' => ['required_if:action,follow_up', 'date'],
        ]);
        $contacts = Contact::query()->visibleTo($request->user())->whereIn('id', $data['ids'])->get();
        // Tout est vérifié avant la première écriture : pas d'action faite à moitié par manque de droits.
        foreach ($contacts as $contact) {
            $this->authorize($data['action'] === 'follow_up' ? 'update' : 'delete', $contact);
        }

        $done = 0;
        $kept = [];
        DB::transaction(function () use ($contacts, $data, &$done, &$kept) {
            foreach ($contacts as $contact) {
                switch ($data['action']) {
                    case 'follow_up':
                        $open = $contact->travelRequests()->whereNotIn('stage', ['gagne', 'perdu'])->get();
                        foreach ($open as $r) {
                            $before = $r->only('next_follow_up_at');
                            $r->update(['next_follow_up_at' => $data['next_follow_up_at']]);
                            ActivityLog::record('request.updated', $r, $before, $r->only('next_follow_up_at'));
                        }
                        if ($open->isEmpty()) {
                            continue 2;
                        }
                        break;
                    case 'archive':
                    case 'restore':
                        $archive = $data['action'] === 'archive';
                        $contact->forceFill(['archived_at' => $archive ? now() : null])->save();
                        ActivityLog::record($archive ? 'contact.archived' : 'contact.restored', $contact);
                        break;
                    case 'delete':
                        if (! $this->erase($contact)) {
                            $kept[] = trim($contact->first_name.' '.$contact->last_name);

                            continue 2;
                        }
                        break;
                }
                $done++;
            }
        });

        return ['done' => $done, 'kept' => $kept];
    }

    /** Ce qu'une suppression définitive emporterait, pour le dire avant de confirmer. */
    public function deletion(Request $request)
    {
        $ids = array_slice(array_filter(array_map('intval', explode(',', (string) $request->query('ids')))), 0, 200);
        $contacts = Contact::query()->visibleTo($request->user())->whereIn('id', $ids)->get();
        abort_if($contacts->isEmpty(), 404);
        foreach ($contacts as $contact) {
            $this->authorize('delete', $contact);
        }
        [$kept, $gone] = $contacts->partition(fn (Contact $c) => $this->hasPayment($c));
        $requests = TravelRequest::query()->whereIn('contact_id', $gone->modelKeys())->pluck('id');
        $quotes = Quote::query()->whereIn('travel_request_id', $requests);

        return [
            'requests' => $requests->count(),
            'quotes' => (clone $quotes)->distinct()->count('reference'),
            'sent' => (clone $quotes)->where('status', '!=', QuoteStatus::Draft)->distinct()->count('reference'),
            'files' => TripFile::query()->whereIn('contact_id', $gone->modelKeys())->count(),
            'kept' => $kept->map(fn (Contact $c) => $c->fullName())->values(),
        ];
    }

    private function hasPayment(Contact $contact): bool
    {
        return $contact->tripFiles()->where(fn ($q) => $q->where('paid_cents', '>', 0)->orWhereHas('commissionLines'))->exists();
    }

    /** Suppression définitive, demandes, devis et dossiers compris. Refusée dès qu'un paiement est enregistré. */
    private function erase(Contact $contact): bool
    {
        if ($this->hasPayment($contact)) {
            return false;
        }
        $requests = $contact->travelRequests()->pluck('id');
        foreach ($contact->tripFiles()->get() as $file) {
            ActivityLog::record('trip.deleted', $file, null, ['reference' => $file->reference]);
            $file->delete();
            ActivityLog::forget(TripFile::class, [$file->id]);
        }
        foreach (Quote::query()->whereIn('travel_request_id', $requests)->get() as $quote) {
            // Un numéro déjà chez un client ne doit pas resservir : le journal le retient (ReferenceGenerator).
            ActivityLog::record($quote->status === QuoteStatus::Draft ? 'quote.deleted' : 'quote.erased', $quote, null, $quote->only(['reference', 'version', 'total_cents']));
            $quote->delete();
            ActivityLog::forget(Quote::class, [$quote->id]);
        }

        $owned = fn ($query, string $morph) => $query->where(fn ($w) => $w->whereMorphedTo($morph, $contact))
            ->orWhere(fn ($w) => $w->where($morph.'_type', (new TravelRequest)->getMorphClass())->whereIn($morph.'_id', $requests));
        Exchange::query()->where(fn ($q) => $owned($q, 'exchangeable'))->delete();
        Task::query()->where(fn ($q) => $owned($q, 'taskable'))->delete();
        // Les messages du site portent ses coordonnées : ils partent avec la fiche.
        SiteMessage::query()->where('contact_id', $contact->id)->orWhereIn('travel_request_id', $requests)->delete();
        $contact->delete(); // les demandes suivent (cascade)
        ActivityLog::record('contact.deleted', $contact);
        ActivityLog::forget(TravelRequest::class, $requests);
        ActivityLog::forget(Contact::class, [$contact->id]);

        return true;
    }

    public function update(Request $request, Contact $contact)
    {
        $this->authorize('update', $contact);
        $user = $request->user();
        $data = $request->validate([
            'civility' => ['nullable', 'string', 'max:10'],
            'first_name' => ['nullable', 'string', 'max:255'],
            'last_name' => ['sometimes', 'required', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            'whatsapp' => ['nullable', 'string', 'max:40'],
            'address' => ['nullable', 'string', 'max:500'],
            'country' => ['nullable', 'string', 'max:100'],
            'nationality' => ['nullable', 'string', 'max:100'],
            'language' => ['nullable', Rule::in(['fr', 'en', 'es'])],
            'apporteur_id' => ['nullable', 'exists:apporteurs,id'],
        ]);

        // L'attribution ne peut être changée que par un administrateur (3.3).
        if (! $user->isAdmin()) {
            unset($data['apporteur_id']);
        }

        $email = array_key_exists('email', $data) ? $data['email'] : $contact->email;
        $phone = array_key_exists('phone', $data) ? $data['phone'] : $contact->phone;
        // Repris d'un ancien fichier sans l'un ni l'autre, un client se corrige quand même.
        if (blank($email) && blank($phone) && ($contact->email_normalized || $contact->phone_e164)) {
            return response()->json(['message' => 'Un email ou un téléphone est obligatoire.'], 422);
        }
        if (Contact::findDuplicate($email, $phone, $contact->id)) {
            return response()->json(['message' => 'Un autre contact utilise déjà cet email ou ce téléphone.', 'duplicate' => true], 409);
        }

        $before = $contact->only(array_keys($data));
        $contact->fill($data + ['updated_by' => $user->id])->save();
        ActivityLog::record('contact.updated', $contact, $before, $contact->only(array_keys($data))); // RG3

        return self::payload($contact);
    }

    public function destroy(Request $request, Contact $contact)
    {
        $this->authorize('delete', $contact); // RG2 : administrateurs seulement, archivage logique
        $contact->forceFill(['archived_at' => now()])->save();
        ActivityLog::record('contact.archived', $contact);

        return response()->noContent();
    }
}
