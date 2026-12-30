<?php

namespace App\Http\Controllers\Api;

use App\Enums\TripFileStatus;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Partner;
use App\Models\PartnerContact;
use App\Models\TripFile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Les agences partenaires et leurs conditions : réservé aux administrateurs. Le lien avec un dossier est dans TripFileController. */
class PartnerController extends Controller
{
    private const PAST = [TripFileStatus::Finished, TripFileStatus::Cancelled];

    private function adminsOnly(Request $request): void
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');
    }

    public function index(Request $request)
    {
        $this->adminsOnly($request);

        return ['data' => Partner::query()->with('contacts')
            ->withCount(['tripFiles as trips', 'tripFiles as running' => fn ($q) => $q->whereNotIn('trip_files.status', self::PAST)])
            ->get()->sortBy(fn (Partner $p) => \Str::lower(\Str::ascii($p->name)))->values()
            ->map(fn (Partner $p) => self::card($p) + ['contacts' => $p->contacts->map(fn ($c) => self::contact($c))->values(), 'trips' => $p->trips, 'running' => $p->running])];
    }

    public function show(Request $request, Partner $partner)
    {
        $this->adminsOnly($request);

        return self::detail($partner);
    }

    public function store(Request $request)
    {
        $this->adminsOnly($request);
        [$own, $refused] = $this->fields($request);
        if ($refused) {
            return $refused;
        }
        $first = $request->validate(['contact' => ['nullable', 'array']] + self::contactRules('contact.', false), self::MESSAGES)['contact'] ?? [];

        return DB::transaction(function () use ($own, $first) {
            $p = Partner::create($own);
            if (array_filter($first)) {
                $p->contacts()->create(['name' => $first['name'] ?? $p->name] + $first);
            }
            ActivityLog::record('partner.created', $p, null, ['name' => $p->name]);

            return response()->json(self::detail($p), 201);
        });
    }

    public function update(Request $request, Partner $partner)
    {
        $this->adminsOnly($request);
        [$own, $refused] = $this->fields($request, $partner);
        if ($refused) {
            return $refused;
        }
        $before = $partner->only(array_keys($own));
        $partner->update($own);
        if ($partner->wasChanged()) {
            ActivityLog::record('partner.updated', $partner, $before, $own);
        }

        return self::detail($partner);
    }

    /** Une agence liée à un dossier s'archive : la supprimer ferait perdre qui a organisé le voyage. */
    public function bulk(Request $request)
    {
        $this->adminsOnly($request);
        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:200'], 'ids.*' => ['integer'],
            'action' => ['required', Rule::in(['archive', 'restore', 'delete'])],
        ]);

        return DB::transaction(function () use ($data) {
            [$done, $kept] = [0, []];
            foreach (Partner::query()->whereKey($data['ids'])->lockForUpdate()->get() as $p) {
                if ($data['action'] === 'delete') {
                    if ($p->tripFiles()->exists()) {
                        $kept[] = $p->name;

                        continue;
                    }
                    ActivityLog::record('partner.deleted', $p, $p->only(['name', 'country']));
                    $p->delete();
                } elseif (($p->archived_at === null) === ($data['action'] === 'archive')) {
                    $p->update(['archived_at' => $data['action'] === 'archive' ? now() : null]);
                    ActivityLog::record($data['action'] === 'archive' ? 'partner.archived' : 'partner.restored', $p);
                } else {
                    continue;
                }
                $done++;
            }

            return ['done' => $done, 'kept' => $kept];
        });
    }

    public function addContact(Request $request, Partner $partner)
    {
        $this->adminsOnly($request);
        $partner->contacts()->create($request->validate(self::contactRules(), self::MESSAGES));

        return response()->json(self::detail($partner), 201);
    }

    public function updateContact(Request $request, Partner $partner, PartnerContact $contact)
    {
        $this->adminsOnly($request);
        abort_unless($contact->partner_id === $partner->id, 404);
        $contact->update($request->validate(self::contactRules(), self::MESSAGES));

        return self::detail($partner);
    }

    public function removeContact(Request $request, Partner $partner, PartnerContact $contact)
    {
        $this->adminsOnly($request);
        abort_unless($contact->partner_id === $partner->id, 404);
        $contact->delete();

        return self::detail($partner);
    }

    /** Les voyages en cours qu'on peut encore lui lier, le prochain départ d'abord. */
    public function linkable(Request $request, Partner $partner)
    {
        $this->adminsOnly($request);

        return ['data' => TripFile::query()->whereNotIn('status', self::PAST)
            ->whereNotIn('id', $partner->tripFiles()->select('trip_files.id'))
            ->with('contact')->orderBy('departure_on')->orderBy('id')->limit(1000)->get()
            ->map(fn (TripFile $f) => ['id' => $f->id, 'reference' => $f->reference, 'client' => $f->contact->fullName(), 'destination' => $f->circuit])];
    }

    private const MESSAGES = [
        'name.required' => 'Écrivez le nom.', 'email.email' => 'Cette adresse semble incomplète.', 'contact.email.email' => 'Cette adresse semble incomplète.',
        'phone.required_without' => 'Ajoutez un téléphone ou un email.', 'phone.required_if_accepted' => 'Un numéro d\'urgence doit avoir un téléphone.',
    ];

    private static function contactRules(string $at = '', bool $whole = true): array
    {
        return [
            $at.'name' => [$whole ? 'required' : 'nullable', 'string', 'max:255'],
            $at.'job' => ['nullable', 'string', 'max:120'],
            $at.'phone' => [...($whole ? ['required_if_accepted:urgent', 'required_without:email'] : []), 'nullable', 'string', 'max:40'],
            $at.'email' => ['nullable', 'email', 'max:254'],
            $at.'urgent' => ['nullable', 'boolean'],
        ];
    }

    /** @return array{0: array, 1: ?JsonResponse} */
    private function fields(Request $request, ?Partner $p = null): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'country' => ['nullable', 'string', 'max:100'],
            'conditions' => ['nullable', 'string', 'max:5000'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'roles' => ['required', 'array', 'min:1'],
            'roles.*' => [Rule::in(array_keys(Partner::ROLES))],
        ], ['name.required' => 'Écrivez le nom de l\'agence.', 'roles.required' => 'Cochez au moins un rôle.']);
        if ($same = Partner::named($data['name'], $p?->id)) {
            return [[], self::duplicate($same)];
        }
        $own = ['name' => trim($data['name'])] + collect($data)->only(['country', 'conditions', 'notes'])->all();
        foreach (Partner::ROLES as $role => $field) {
            $own[$field] = in_array($role, $data['roles'], true);
        }

        return [$own, null];
    }

    public static function duplicate(Partner $same)
    {
        return response()->json([
            'message' => $same->name.' existe déjà'.($same->archived_at ? ' dans les archives' : '').'.',
            'duplicate_id' => $same->id,
        ], 409);
    }

    private static function card(Partner $p): array
    {
        return $p->only(['id', 'name', 'country']) + ['roles' => $p->roles(), 'archived' => $p->archived_at !== null];
    }

    private static function contact(PartnerContact $c): array
    {
        return $c->only(['id', 'name', 'job', 'phone', 'email', 'urgent']);
    }

    private static function detail(Partner $p): array
    {
        $trips = $p->tripFiles()->with('contact')->orderByDesc('departure_on')->orderByDesc('trip_files.id')->get();
        $row = fn (TripFile $f) => [
            'id' => $f->id, 'reference' => $f->reference, 'client' => $f->contact->fullName(), 'destination' => $f->circuit, 'status' => $f->status->value,
            'departure_on' => $f->departure_on?->toDateString(), 'return_on' => $f->return_on?->toDateString(),
            'role' => $f->pivot->role, 'partner_reference' => $f->pivot->reference,
        ];
        [$past, $running] = $trips->partition(fn (TripFile $f) => in_array($f->status, self::PAST, true));

        return self::card($p) + $p->only(['conditions', 'notes']) + [
            'contacts' => $p->contacts()->get()->map(fn ($c) => self::contact($c))->values(),
            // Le prochain départ d'abord ; pour ce qui est passé, le plus récent.
            'running_trips' => $running->reverse()->map($row)->values(),
            'past_trips' => $past->map($row)->values(),
        ];
    }
}
