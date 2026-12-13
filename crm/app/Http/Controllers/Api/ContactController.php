<?php

namespace App\Http\Controllers\Api;

use App\Enums\ContactSource;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Contact;
use Illuminate\Http\Request;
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

        $query = Contact::query()->visibleTo($request->user())->whereNull('archived_at')
            ->with(['travelRequests' => fn ($r) => $r->latest()])
            ->when($q !== '', fn ($b) => $b->where(function ($w) use ($q) {
                $like = '%'.str_replace(['%', '_'], ['\%', '\_'], mb_strtolower($q)).'%';
                $w->whereRaw('lower(last_name) like ?', [$like])
                    ->orWhereRaw('lower(coalesce(first_name, \'\')) like ?', [$like])
                    ->orWhere('email_normalized', 'like', $like)
                    ->orWhere('phone_e164', 'like', '%'.preg_replace('/\D+/', '', $q).'%')
                    ->orWhereRaw('lower(coalesce(country, \'\')) like ?', [$like]);
            }))
            ->latest('id');

        $page = $query->paginate(25);

        return [
            'data' => $page->getCollection()->map(function (Contact $c) {
                $open = $c->travelRequests->first(fn ($r) => $r->stage->isActive());

                return self::payload($c) + [
                    'state' => $open ? 'prospect' : 'contact',
                    'stage' => $open?->stage->value,
                    'next_follow_up_at' => $open?->next_follow_up_at?->toIso8601String(),
                ];
            })->values(),
            'meta' => ['page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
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
                'message' => 'Un contact existe déjà avec cet email ou ce téléphone.',
                'duplicate' => true,
                'duplicate_id' => $user->isAdmin() ? $dup->id : null,
            ], 409);
        }

        unset($data['force']);
        // Un apporteur est toujours le propriétaire de ce qu'il crée ; l'attribution est réservée aux administrateurs.
        $data['apporteur_id'] = $user->isAdmin() ? ($data['apporteur_id'] ?? null) : $user->apporteur?->id;
        $data['source'] ??= $user->isAdmin() ? ContactSource::Other->value : ContactSource::Apporteur->value;
        $data['created_by'] = $data['updated_by'] = $user->id;

        $contact = Contact::create($data);
        ActivityLog::record('contact.created', $contact, null, ['id' => $contact->id]);

        return response()->json(self::payload($contact), 201);
    }

    public function show(Request $request, Contact $contact)
    {
        $this->authorize('view', $contact);
        $contact->load(['travelRequests' => fn ($r) => $r->latest()]);

        return self::payload($contact) + [
            'state' => $contact->state(),
            'requests' => $contact->travelRequests->map(fn ($r) => TravelRequestController::payload($r))->values(),
        ];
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
        if (blank($email) && blank($phone)) {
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
