<?php

namespace App\Http\Controllers\Api;

use App\Enums\RequestStage;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\TravelRequest;
use Illuminate\Http\Request;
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

        $page = TravelRequest::query()->visibleTo($request->user())->live()->with('contact:id,first_name,last_name,email,phone')
            ->when($stage, fn ($q) => $q->where('stage', $stage))
            ->when($source, fn ($q) => $q->where('source', $source))
            ->when($request->boolean('missing_follow_up'), fn ($q) => $q->missingFollowUp())
            ->when($recent, fn ($q) => $q->latest(), fn ($q) => $q->orderByRaw('next_follow_up_at is null desc')->orderBy('next_follow_up_at'))
            ->latest('id')
            ->paginate(min(max((int) $request->query('per_page', 25), 1), 200));

        return [
            'data' => $page->getCollection()->map(fn ($r) => self::payload($r) + [
                'contact_name' => trim(($r->contact->first_name ?? '').' '.$r->contact->last_name),
                'contact_email' => $r->contact->email,
                'contact_phone' => $r->contact->phone,
            ])->values(),
            'meta' => ['page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ];
    }

    public function store(Request $request)
    {
        $this->authorize('create', TravelRequest::class);
        $user = $request->user();
        $data = $request->validate([
            'contact_id' => ['required', 'exists:contacts,id'],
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

        $req = TravelRequest::create($data + [
            'source' => $contact->source,
            'apporteur_id' => $contact->apporteur_id,
            'owner_id' => $user->id,
            // RG8 : jamais de prospect actif sans prochaine relance ; par défaut demain.
            'next_follow_up_at' => $data['next_follow_up_at'] ?? now()->addDay()->setTime(9, 0),
        ]);
        ActivityLog::record('request.created', $req);

        return response()->json(self::payload($req), 201);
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

        return response()->noContent();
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
        ActivityLog::record('request.stage', $travelRequest, ['stage' => $from], ['stage' => $data['stage']]);

        return self::payload($travelRequest->fresh());
    }
}
