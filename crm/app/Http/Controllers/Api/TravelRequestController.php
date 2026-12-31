<?php

namespace App\Http\Controllers\Api;

use App\Enums\ContactSource;
use App\Enums\QuoteStatus;
use App\Enums\RequestStage;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\TravelRequest;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class TravelRequestController extends Controller
{
    public static function payload(TravelRequest $r): array
    {
        return [
            'id' => $r->id,
            'contact_id' => $r->contact_id,
            'stage' => $r->stage->value,
            'stage_label' => $r->stage->label(),
            'source' => $r->source,
            'created_with_quote' => $r->created_with_quote,
            'destination' => $r->destination,
            'budget_cents' => $r->budget_cents,
            'desired_start' => $r->desired_start?->toDateString(),
            'desired_end' => $r->desired_end?->toDateString(),
            'travelers_count' => $r->travelers_count,
            'lost_reason' => $r->lost_reason,
            'next_follow_up_at' => $r->next_follow_up_at?->toIso8601String(),
            'owner_id' => $r->owner_id,
            'apporteur_id' => $r->apporteur_id,
            'notes' => $r->notes,
            'allowed_next' => array_map(fn (RequestStage $s) => ['value' => $s->value, 'label' => $s->label()], $r->stage->allowedNext()),
            'created_at' => $r->created_at?->toIso8601String(),
        ];
    }

    public function index(Request $request)
    {
        $this->authorize('viewAny', TravelRequest::class);
        $stage = $request->query('stage');

        $source = $request->query('source');
        $recent = $request->query('sort') === 'recent';

        $page = TravelRequest::query()->visibleTo($request->user())->live()->with('contact:id,first_name,last_name,email,phone')->withExists('quotes')
            ->when($stage, fn ($q) => $q->where('stage', $stage))
            ->when($source, fn ($q) => $q->where('source', $source))
            ->when($request->boolean('missing_follow_up'), fn ($q) => $q->missingFollowUp())
            ->when($recent, fn ($q) => $q->latest(), fn ($q) => $q->orderByRaw('next_follow_up_at is null desc')->orderBy('next_follow_up_at'))
            ->latest('id')
            ->paginate(min(max((int) $request->query('per_page', 25), 1), 200));

        $quoted = $source === ContactSource::Site->value ? self::quotedElsewhere($page->getCollection()) : [];

        return [
            'data' => $page->getCollection()->map(fn ($r) => self::payload($r) + [
                'other_quote' => $quoted[$r->id] ?? null,
                'has_quote' => (bool) $r->quotes_exists,
                'contact_name' => trim(($r->contact->first_name ?? '').' '.$r->contact->last_name),
                'contact_email' => $r->contact->email,
                'contact_phone' => $r->contact->phone,
            ])->values(),
            'meta' => ['page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ];
    }

    /**
     * Les demandes sans devis dont le client en a déjà un en cours pour un autre voyage : il a appelé,
     * puis rempli le formulaire. Sans ce signal, deux personnes préparent deux devis.
     */
    private static function quotedElsewhere(Collection $requests): array
    {
        $active = TravelRequest::query()->whereIn('contact_id', $requests->pluck('contact_id')->unique())
            ->whereNotIn('stage', [RequestStage::Won, RequestStage::Lost])
            ->with(['quotes' => fn ($q) => $q->latest('version')->latest('id')])->latest('id')->get();
        $own = $active->filter(fn ($r) => in_array($r->quotes->first()?->currentStatus(), [QuoteStatus::Draft, QuoteStatus::Sent], true));

        return $requests
            ->filter(fn ($r) => $r->stage->isActive() && ! $own->contains('id', $r->id))
            ->mapWithKeys(fn ($r) => [$r->id => $own->firstWhere('contact_id', $r->contact_id)])
            ->filter()
            ->map(fn ($r) => [
                'id' => $r->quotes->first()->id,
                'reference' => $r->quotes->first()->reference,
                'status' => $r->quotes->first()->currentStatus()->value,
                'destination' => $r->destination,
            ])->all();
    }

    /** Une demande ajoutée par l'équipe. Elle ne passe jamais pour un envoi du site, même si le client en vient. */
    public static function open(Contact $contact, array $data, bool $withQuote = false): TravelRequest
    {
        $source = $data['source'] ?? $contact->source;
        $req = TravelRequest::create([
            'source' => $source === ContactSource::Site->value ? ContactSource::Other->value : $source,
            // Un devis se prépare après avoir parlé au client : ce n'est plus une demande à découvrir.
            'stage' => $withQuote ? RequestStage::InDiscussion : RequestStage::New,
            'created_with_quote' => $withQuote,
            'contact_id' => $contact->id,
            'apporteur_id' => $contact->apporteur_id,
            'owner_id' => auth()->id(),
            // RG8 : jamais de prospect actif sans prochaine relance ; par défaut demain.
            'next_follow_up_at' => $data['next_follow_up_at'] ?? now()->addDay()->setTime(9, 0),
        ] + $data);
        ActivityLog::record($withQuote ? 'request.created_with_quote' : 'request.created', $req);

        return $req;
    }

    public function store(Request $request)
    {
        $this->authorize('create', TravelRequest::class);
        $data = $request->validate([
            'contact_id' => ['required', 'exists:contacts,id'],
            'source' => ['nullable', Rule::in(ContactSource::typed())],
            'destination' => ['nullable', 'string', 'max:255'],
            'budget_cents' => ['nullable', 'integer', 'min:0'],
            'desired_start' => ['nullable', 'date'],
            'desired_end' => ['nullable', 'date', 'after_or_equal:desired_start'],
            'travelers_count' => ['nullable', 'integer', 'min:1', 'max:200'],
            'next_follow_up_at' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);

        $contact = Contact::findOrFail($data['contact_id']);
        $this->authorize('view', $contact); // impossible de rattacher une demande à une fiche qu'on ne voit pas

        return response()->json(self::payload(self::open($contact, $data)), 201);
    }

    public function update(Request $request, TravelRequest $travelRequest)
    {
        $this->authorize('update', $travelRequest);
        $data = $request->validate([
            'destination' => ['nullable', 'string', 'max:255'],
            'budget_cents' => ['nullable', 'integer', 'min:0'],
            'desired_start' => ['nullable', 'date'],
            'desired_end' => ['nullable', 'date', Rule::when($request->filled('desired_start'), 'after_or_equal:desired_start')],
            'travelers_count' => ['nullable', 'integer', 'min:1', 'max:200'],
            'next_follow_up_at' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);

        // RG8 : on ne peut pas retirer la relance d'un prospect actif.
        if (array_key_exists('next_follow_up_at', $data) && $data['next_follow_up_at'] === null && $travelRequest->stage->isActive()) {
            return response()->json(['message' => 'Un prospect actif doit avoir une prochaine relance.'], 422);
        }

        $before = $travelRequest->only(array_keys($data));
        $travelRequest->update($data);
        ActivityLog::record('request.updated', $travelRequest, $before, $travelRequest->only(array_keys($data)));

        return self::payload($travelRequest);
    }

    public function destroy(TravelRequest $travelRequest)
    {
        $this->authorize('delete', $travelRequest);
        // Un devis est une pièce commerciale : la demande se classe « Perdu » au lieu de disparaître.
        if ($travelRequest->quotes()->exists()) {
            return response()->json(['message' => 'Cette demande a un devis : marquez-la « Perdu ».'], 422);
        }
        $travelRequest->delete();
        ActivityLog::record('request.deleted', $travelRequest);
        ActivityLog::forget(TravelRequest::class, [$travelRequest->id]);

        return response()->noContent();
    }

    /** Actions sur une sélection de demandes. « Devis envoyé » et « Gagné » restent des gestes faits client par client. */
    public function bulk(Request $request)
    {
        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:200'],
            'ids.*' => ['integer'],
            'action' => ['required', Rule::in(['follow_up', 'stage', 'delete'])],
            'next_follow_up_at' => ['required_if:action,follow_up', 'date'],
            'stage' => ['required_if:action,stage', Rule::enum(RequestStage::class)->except([RequestStage::QuoteSent, RequestStage::Won])],
            'lost_reason' => ['required_if:stage,perdu', 'nullable', 'string', 'max:255'],
        ]);
        $requests = TravelRequest::query()->visibleTo($request->user())->whereIn('id', $data['ids'])->get();
        // Tout est vérifié avant la première écriture.
        foreach ($requests as $r) {
            $this->authorize($data['action'] === 'delete' ? 'delete' : 'update', $r);
        }

        $done = 0;
        $kept = [];
        $changed = [];
        DB::transaction(function () use ($requests, $data, &$done, &$kept, &$changed) {
            foreach (TravelRequest::query()->whereKey($requests->modelKeys())->with('contact')->lockForUpdate()->get() as $r) {
                if (! self::applyTo($r, $data)) {
                    $kept[] = $r->contact->fullName();

                    continue;
                }
                $done++;
                if ($r->exists) {
                    $changed[] = self::payload($r);
                }
            }
        });

        return ['done' => $done, 'kept' => $kept, 'requests' => $changed];
    }

    /** Faux si cette demande ne peut pas suivre : elle a un devis, elle est close, ou son étape a changé entre-temps. */
    private static function applyTo(TravelRequest $r, array $data): bool
    {
        if ($data['action'] === 'delete') {
            if ($r->quotes()->exists()) {
                return false;
            }
            $r->delete();
            ActivityLog::record('request.deleted', $r);
            ActivityLog::forget(TravelRequest::class, [$r->id]);

            return true;
        }
        if ($data['action'] === 'follow_up') {
            if (! $r->stage->isActive()) {
                return false;
            }
            $before = $r->only('next_follow_up_at');
            $r->update(['next_follow_up_at' => $data['next_follow_up_at']]);
            ActivityLog::record('request.updated', $r, $before, $r->only('next_follow_up_at'));

            return true;
        }
        $from = $r->stage;
        $to = RequestStage::from($data['stage']);
        if (! in_array($to, $from->allowedNext(), true)) {
            return false;
        }
        $r->moveTo($to, $data['lost_reason'] ?? null);
        ActivityLog::record('request.stage', $r, ['stage' => $from->value], array_filter(['stage' => $to->value, 'reason' => $r->lost_reason]));

        return true;
    }

    public function stage(Request $request, TravelRequest $travelRequest)
    {
        $this->authorize('update', $travelRequest);
        $data = $request->validate([
            'stage' => ['required', Rule::enum(RequestStage::class)],
            'lost_reason' => ['nullable', 'string', 'max:255'],
        ]);

        $from = $travelRequest->stage->value;
        try {
            $travelRequest->moveTo(RequestStage::from($data['stage']), $data['lost_reason'] ?? null);
        } catch (\DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
        ActivityLog::record('request.stage', $travelRequest, ['stage' => $from], array_filter(['stage' => $data['stage'], 'reason' => $travelRequest->lost_reason]));

        return self::payload($travelRequest->fresh());
    }
}
