<?php

namespace App\Http\Controllers\Api;

use App\Enums\RequestStage;
use App\Enums\TripFileStatus;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Document;
use App\Models\Exchange;
use App\Models\Partner;
use App\Models\Task;
use App\Models\Traveler;
use App\Models\TripFile;
use App\Models\TripPayment;
use App\Models\User;
use App\Services\DocumentStore;
use App\Services\ReferenceGenerator;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class TripFileController extends Controller
{
    /** Ce qu'une ligne de liste ou une fiche client montre d'un dossier. */
    public static function summary(TripFile $f): array
    {
        return [
            'id' => $f->id,
            'reference' => $f->reference,
            'status' => $f->status->value,
            'quote_id' => $f->quote_id,
            'travel_request_id' => $f->travel_request_id,
            'destination' => $f->circuit,
            'departure_on' => $f->departure_on?->toDateString(),
            'return_on' => $f->return_on?->toDateString(),
            'total_cents' => $f->total_cents,
            'paid_cents' => $f->paid_cents,
            'payment_unknown' => $f->payment_unknown,
            'travelers_count' => $f->travelers->count(),
            'travelers_done' => $f->travelers->count() - $f->incomplete()->count(),
            'todo' => $f->todo(),
            'can_pay' => auth()->user()?->isAdmin() ?? false,
        ];
    }

    /** Où en est la conversation avec le client sur ce voyage. */
    public static function written(TripFile $f, bool $canWrite): array
    {
        return [
            'can_write' => $canWrite,
            'to_thank' => TripFile::query()->whereKey($f->id)->toThank()->exists(),
            'last_message' => $f->messages()->whereNotNull('template')->latest('id')->first()?->brief(),
            'remind_on' => Task::query()->whereMorphedTo('taskable', $f)->where('origin', 'automatique')->where('status', 'a_faire')->where('owner_id', auth()->id())->first()?->due_at?->toDateString(),
        ];
    }

    public static function payload(TripFile $f): array
    {
        $f->loadMissing(['contact', 'quote', 'owner', 'travelers', 'payments']);
        $c = $f->contact;

        return self::summary($f) + [
            'deposit_cents' => $f->schedule()['deposit_cents'],
            'balance_due_on' => $f->schedule()['balance_due_on'],
            'owner' => $f->owner?->only(['id', 'name']),
            'quote' => $f->quote?->only(['id', 'reference', 'version']),
            'contact' => $c->only(['id', 'first_name', 'last_name', 'email', 'phone', 'whatsapp']) + ['name' => $c->fullName(), 'anonymized' => $c->anonymized_at !== null],
            'travelers' => $f->travelers->map(fn (Traveler $t) => self::traveler($t, $f))->values(),
            'payments' => $f->payments->map(fn (TripPayment $p) => self::payment($p))->values(),
            'documents' => $f->documents()->visibleTo(auth()->user())->with('author:id,name')->get()->map(fn (Document $d) => DocumentController::shape($d))->values(),
            'on_record' => auth()->user()->can('update', $f) && auth()->user()->can('update', $c) ? $f->onRecord()->map(fn (Document $d) => $d->only(['id', 'type', 'name']) + [
                'ext' => Document::FORMATS[$d->mime], 'traveler_id' => $d->for, 'added_at' => $d->saved_at->toIso8601String(),
            ])->values() : [],
            'documents_ready' => DocumentStore::ready(),
            'partners' => self::partners($f),
            'cancel' => $f->status !== TripFileStatus::Cancelled ? null : [
                'by' => $f->cancelled_by, 'reason' => $f->cancel_reason, 'on' => $f->cancelled_on?->toDateString(),
                'refund_cents' => $f->refund_cents, 'refunded_on' => $f->refunded_on?->toDateString(),
            ],
            'terms' => $f->cancellationTerms(),
            ...self::written($f, $c->archived_at === null),
            'history' => self::history($f),
        ];
    }

    /** Un apporteur voit qui organise le voyage et qui appeler en urgence ; jamais l'agence qui a envoyé le client. */
    private static function partners(TripFile $f): Collection
    {
        $admin = auth()->user()?->isAdmin() ?? false;

        return $f->partners()->with('contacts')->get()
            ->filter(fn (Partner $p) => $admin || $p->pivot->role === 'organise')
            ->map(fn (Partner $p) => $p->only(['id', 'name', 'country']) + [
                'role' => $p->pivot->role,
                'reference' => $p->pivot->reference,
                'urgent' => $p->pivot->role !== 'organise' ? [] : $p->contacts->where('urgent', true)->map(fn ($c) => $c->only(['name', 'phone']))->values(),
            ])->values();
    }

    /** RG12 : le numéro de passeport ne sort pas ici, seulement ses deux derniers caractères. */
    private static function traveler(Traveler $t, TripFile $f): array
    {
        return $t->only(['id', 'first_name', 'last_name', 'nationality', 'special_needs']) + [
            'birth_date' => $t->birth_date?->toDateString(),
            'passport_expires_on' => $t->passport_expires_on?->toDateString(),
            'passport_hint' => filled($t->passport_number) ? mb_substr($t->passport_number, -2) : null,
            'complete' => $t->isComplete(),
            'passport_short' => $t->passportExpiresSoon($f->return_on),
        ];
    }

    private static function payment(TripPayment $p): array
    {
        return $p->only(['id', 'amount_cents', 'method', 'note']) + ['received_on' => $p->received_on->toDateString()];
    }

    public function index(Request $request)
    {
        $this->authorize('viewAny', TripFile::class);
        TripFile::upkeep();
        $user = $request->user();
        $term = trim(mb_substr((string) $request->query('q'), 0, 100));

        $base = fn () => TripFile::query()->visibleTo($user)->when($term !== '', fn ($q) => $q->search($term))->broughtBy($user, $request->query('apporteur'));
        $running = [TripFileStatus::Pending, TripFileStatus::Confirmed, TripFileStatus::Paid];
        // Ce qui est à faire dépend des dates et des voyageurs : la même règle que la fiche, jamais une copie en SQL.
        $toDo = $base()->mayNeedWork()->with(['travelers:id,trip_file_id,first_name,last_name,birth_date,passport_expires_on', 'quote:id,sent_at', 'documents:id,trip_file_id,type,sent_at'])->get()
            ->filter(fn (TripFile $f) => $f->todo()['tone'] !== 'quiet')->modelKeys();
        $filters = [
            'encours' => fn ($q) => $q->whereIn('status', $running),
            'traiter' => fn ($q) => $q->whereKey($toDo),
            'termine' => fn ($q) => $q->where('status', TripFileStatus::Finished),
            'annule' => fn ($q) => $q->where('status', TripFileStatus::Cancelled),
            'tous' => fn ($q) => $q,
        ];
        $key = (string) $request->query('filter');
        $key = isset($filters[$key]) ? $key : 'encours';

        // Le prochain départ d'abord ; pour ce qui est passé, le plus récent.
        $page = $filters[$key]($base())->with(['contact', 'owner', 'quote', 'travelers', 'documents'])
            ->orderBy('departure_on', in_array($key, ['encours', 'traiter'], true) ? 'asc' : 'desc')->orderBy('id')->paginate(50);

        return [
            'data' => $page->getCollection()->map(fn (TripFile $f) => self::summary($f) + [
                'contact_name' => $f->contact->fullName(),
                'owner' => $f->owner?->only(['id', 'name']),
            ])->values(),
            'meta' => [
                'page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(),
                'counts' => array_map(fn ($f) => $f($base())->count(), $filters),
                'people' => $user->isAdmin() ? User::query()->where('active', true)->orderBy('name')->get(['id', 'name']) : [],
                'apporteur' => Apporteur::chosen($user, $request->query('apporteur')),
            ],
        ];
    }

    public function show(TripFile $tripFile)
    {
        $this->authorize('view', $tripFile);

        return self::payload($tripFile);
    }

    /** Un voyage déjà vendu sans devis ici. La fiche du client, si elle manque, naît avec lui ou pas du tout. */
    public function store(Request $request)
    {
        $this->authorize('create', TripFile::class);
        $data = $request->validate(['contact_id' => ['nullable', 'integer'], 'request_id' => ['nullable', 'integer'], 'travelers_count' => ['required', 'integer', 'min:1', 'max:200']] + self::tripRules());

        return retry(3, function () use ($request, $data) {
            DB::beginTransaction();
            try {
                if ($id = $data['contact_id'] ?? null) {
                    $contact = Contact::lockForUpdate()->findOrFail($id);
                    $this->authorize('update', $contact);
                    abort_if($contact->archived_at !== null, 422, 'Cette fiche est archivée : restaurez-la d\'abord.');
                } else {
                    $created = app(ContactController::class)->store($request);
                    if ($created->getStatusCode() !== 201) {
                        DB::rollBack();

                        return $created; // doublon, ou aucun moyen de joindre le client
                    }
                    $contact = Contact::findOrFail($created->getData()->id);
                }

                $sold = ($data['request_id'] ?? null) ? $contact->travelRequests()->findOrFail($data['request_id']) : null;
                if ($sold) {
                    $this->authorize('update', $sold);
                    abort_unless($sold->stage->isActive(), 422, 'Cette demande est déjà fermée.');
                    $sold->advanceTo(RequestStage::Won);
                }

                $file = TripFile::create([
                    'reference' => ReferenceGenerator::next(),
                    'travel_request_id' => $sold?->id,
                    'contact_id' => $contact->id,
                    'apporteur_id' => $contact->apporteur_id,
                    'owner_id' => $request->user()->id,
                    'circuit' => $data['destination'],
                ] + collect($data)->only(['departure_on', 'return_on', 'total_cents'])->all());
                $file->openSeats($data['travelers_count']);
                $file->sync();
                ActivityLog::record('trip.created', $file, null, ['reference' => $file->reference, 'without_quote' => true]);
                DB::commit();

                return response()->json(self::payload($file->fresh()), 201);
            } catch (\Throwable $e) {
                DB::rollBack();
                throw $e;
            }
        }, 50, fn ($e) => $e instanceof UniqueConstraintViolationException);
    }

    private static function tripRules(): array
    {
        return [
            'destination' => ['required', 'string', 'max:255'],
            'departure_on' => ['required', 'date_format:Y-m-d'],
            'return_on' => ['required', 'date_format:Y-m-d', 'after_or_equal:departure_on'],
            'total_cents' => ['required', 'integer', 'min:1', 'max:1000000000'],
        ];
    }

    public function update(Request $request, TripFile $tripFile)
    {
        $data = $request->validate(self::tripRules());

        return $this->change($tripFile, function (TripFile $f) use ($data) {
            $keep = fn () => ['destination' => $f->circuit, 'departure_on' => $f->departure_on?->toDateString(), 'return_on' => $f->return_on?->toDateString(), 'total_cents' => $f->total_cents];
            $before = $keep();
            // Baisser le prix au montant déjà reçu rendrait la commission due.
            if (! auth()->user()->isAdmin() && (int) $data['total_cents'] !== $f->total_cents) {
                throw new \DomainException('Seule la direction change le prix d\'un voyage vendu. Si le prix affiché n\'est plus le bon, rechargez la page.');
            }
            $f->update(['circuit' => $data['destination']] + collect($data)->except('destination')->all());
            if ($before !== $keep()) {
                ActivityLog::record('trip.updated', $f, $before, $keep());
            }
        });
    }

    private const PARTNER_RULES = ['role' => ['required', 'in:organise,envoie'], 'reference' => ['nullable', 'string', 'max:60']];

    /** Lier une agence déjà connue, ou corriger ce lien. Aussi après l'annulation : le dossier garde qui l'organisait. */
    public function setPartner(Request $request, TripFile $tripFile, Partner $partner)
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');
        $data = $request->validate(self::PARTNER_RULES);

        return $this->change($tripFile, fn (TripFile $f) => self::link($f, $partner, $data), [], true);
    }

    /** Une agence qui n'est pas encore dans la liste : créée et liée, ou rien. */
    public function addPartner(Request $request, TripFile $tripFile)
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');
        $data = $request->validate(['name' => ['required', 'string', 'max:255'], 'country' => ['nullable', 'string', 'max:100']] + self::PARTNER_RULES, ['name.required' => 'Écrivez le nom de l\'agence.']);
        if ($same = Partner::named($data['name'])) {
            return PartnerController::duplicate($same);
        }

        return $this->change($tripFile, function (TripFile $f) use ($data) {
            $p = Partner::create(['name' => trim($data['name']), 'country' => $data['country'] ?? null, Partner::ROLES[$data['role']] => true]);
            ActivityLog::record('partner.created', $p, null, ['name' => $p->name]);
            self::link($f, $p, $data);
        }, [], true);
    }

    public function removePartner(Request $request, TripFile $tripFile, Partner $partner)
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');

        return $this->change($tripFile, function (TripFile $f) use ($partner) {
            $was = $f->partners()->find($partner->id)?->pivot;
            if ($was) {
                $f->partners()->detach($partner->id);
                ActivityLog::record('trip.partner_removed', $f, null, ['name' => $partner->name, 'private' => $was->role === 'envoie']);
            }
        }, [], true);
    }

    private static function link(TripFile $f, Partner $p, array $data): void
    {
        $was = $f->partners()->find($p->id)?->pivot;
        if (! $was && $p->archived_at) {
            throw new \DomainException($p->name.' est archivée : remettez-la d\'abord dans la liste.');
        }
        $f->partners()->syncWithoutDetaching([$p->id => ['role' => $data['role'], 'reference' => $data['reference'] ?? null]]);
        // Ce qu'elle fait dans un dossier se retrouve dans les filtres de la liste.
        $p->update([Partner::ROLES[$data['role']] => true]);
        if ($was?->role !== $data['role']) {
            ActivityLog::record('trip.partner_linked', $f, null, ['name' => $p->name, 'role' => $data['role'], 'private' => in_array('envoie', [$was?->role, $data['role']], true)]);
        }
    }

    /** Un paiement complet rend une commission due : qui la touche ne peut pas le noter. */
    private function paymentsByAdmins(): void
    {
        abort_unless(auth()->user()->isAdmin(), 403, 'Seule la direction note les paiements.');
    }

    public function addPayment(Request $request, TripFile $tripFile)
    {
        $this->paymentsByAdmins();
        $data = $this->paymentData($request, $tripFile);

        return $this->change($tripFile, function (TripFile $f) use ($data) {
            $p = $f->payments()->create($data + ['created_by' => auth()->id()]);
            ActivityLog::record('payment.added', $f, null, ['payment_id' => $p->id] + self::payment($p));
        });
    }

    public function updatePayment(Request $request, TripFile $tripFile, TripPayment $payment)
    {
        $this->paymentsByAdmins();
        abort_unless($payment->trip_file_id === $tripFile->id, 404);
        $data = $this->paymentData($request, $tripFile);

        return $this->change($tripFile, function (TripFile $f) use ($data, $payment) {
            $before = self::payment($payment);
            $payment->update($data);
            ActivityLog::record('payment.updated', $f, $before, self::payment($payment));
        });
    }

    public function deletePayment(TripFile $tripFile, TripPayment $payment)
    {
        $this->paymentsByAdmins();
        abort_unless($payment->trip_file_id === $tripFile->id, 404);

        return $this->change($tripFile, function (TripFile $f) use ($payment) {
            $payment->delete();
            ActivityLog::record('payment.deleted', $f, self::payment($payment));
        });
    }

    private function paymentData(Request $request, TripFile $f): array
    {
        $data = $request->validate([
            'amount_cents' => ['required', 'integer', 'min:1', 'max:1000000000'],
            'received_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            // « Inconnu » ne se choisit pas : seul un paiement repris d'un fichier le retrouve, quand on défait une correction.
            'method' => ['required', Rule::in([...TripPayment::METHODS, ...($f->import_id ? [TripPayment::UNKNOWN] : [])])],
            'note' => ['nullable', 'string', 'max:255'],
        ], ['received_on.before_or_equal' => 'Choisissez une date passée ou aujourd\'hui.']);

        return ['note' => $data['note'] ?? null] + $data;
    }

    /** Une place de plus ; `restore` remet un voyageur retiré à l'instant, tel qu'il était. */
    public function addTraveler(Request $request, TripFile $tripFile)
    {
        $data = $request->validate(['restore' => ['nullable', 'string', 'max:8000']]);
        $fields = [];
        if ($data['restore'] ?? null) {
            try {
                $back = json_decode(Crypt::decryptString($data['restore']), true);
            } catch (DecryptException) {
                $back = null;
            }
            abort_unless(($back['trip_file_id'] ?? null) === $tripFile->id, 422, 'Ce voyageur ne peut plus être remis.');
            $fields = $back;
        }
        $copies = $fields['documents'] ?? [];
        unset($fields['documents']);

        return $this->change($tripFile, function (TripFile $f) use ($fields, $copies) {
            if ($f->travelers()->count() >= 200) {
                throw new \DomainException('Un dossier compte 200 voyageurs au plus.');
            }
            $t = $f->travelers()->create($fields);
            $his = fn () => Document::withTrashed()->where('trip_file_id', $f->id)->whereKey($copies);
            $his()->update(['traveler_id' => $t->id]);
            $his()->where('type', Document::PASSPORT)->update(['deleted_at' => null]);
            ActivityLog::record($fields ? 'traveler.restored' : 'traveler.added', $f, null, ['traveler_id' => $t->id, 'name' => $t->name()]);
        });
    }

    public function updateTraveler(Request $request, TripFile $tripFile, Traveler $traveler)
    {
        abort_unless($traveler->trip_file_id === $tripFile->id, 404);
        $data = $request->validate([
            'first_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'last_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'birth_date' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after:1900-01-01', 'before_or_equal:today'],
            'nationality' => ['sometimes', 'nullable', 'string', 'max:100'],
            'passport_number' => ['sometimes', 'nullable', 'string', 'max:30'],
            'passport_expires_on' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after:1900-01-01', 'before:2100-01-01'],
            'special_needs' => ['sometimes', 'nullable', 'string', 'max:1000'],
        ], [
            'birth_date.*' => 'Vérifiez la date de naissance.',
            'passport_expires_on.*' => 'Vérifiez la date d\'expiration.',
            'passport_number.max' => 'Ce numéro de passeport est trop long.',
        ]);

        return $this->change($tripFile, function (TripFile $f) use ($data, $traveler) {
            $traveler->update($data);
            // Les champs touchés, jamais leur contenu : le journal ne s'efface pas, ces données si (RG14).
            ActivityLog::record('traveler.updated', $f, null, ['traveler_id' => $traveler->id, 'fields' => array_keys($data)]);
        });
    }

    public function removeTraveler(TripFile $tripFile, Traveler $traveler)
    {
        abort_unless($traveler->trip_file_id === $tripFile->id, 404);
        $copies = $tripFile->documents()->where('traveler_id', $traveler->id)->pluck('id')->all();
        // Chiffré, passeport compris : seul le serveur saura le relire si la personne clique « Défaire ».
        $undo = Crypt::encryptString(json_encode([
            'documents' => $copies, 'trip_file_id' => $tripFile->id, 'birth_date' => $traveler->birth_date?->toDateString(),
            'passport_expires_on' => $traveler->passport_expires_on?->toDateString(), 'passport_number' => $traveler->passport_number,
        ] + $traveler->only(['contact_id', 'first_name', 'last_name', 'nationality', 'special_needs', 'is_main'])));

        return $this->change($tripFile, function (TripFile $f) use ($traveler, $copies) {
            if ($f->travelers()->count() < 2) {
                throw new \DomainException('Un voyage garde au moins un voyageur. S\'il n\'a plus lieu, annulez-le.');
            }
            $f->documents()->whereKey($copies)->where('type', Document::PASSPORT)->get()->each->delete(); // son passeport part avec lui
            $traveler->delete();
            ActivityLog::record('traveler.removed', $f, null, ['name' => $traveler->name()]);
        }, ['restore' => $undo]);
    }

    /** RG12 : voir le numéro de passeport est un geste explicite, et il laisse une trace. */
    public function passport(TripFile $tripFile, Traveler $traveler)
    {
        $this->authorize('view', $tripFile);
        abort_unless($traveler->trip_file_id === $tripFile->id, 404);
        ActivityLog::record('traveler.passport_viewed', $tripFile, null, ['traveler_id' => $traveler->id, 'name' => $traveler->name()]);

        return response()->json(['number' => $traveler->passport_number])->header('Cache-Control', 'private, no-store');
    }

    public function cancel(Request $request, TripFile $tripFile)
    {
        $data = $request->validate([
            'by' => ['required', Rule::in(['client', 'agence'])],
            'reason' => ['required', 'string', 'max:255'],
            'refund_cents' => ['required', 'integer', 'min:0'],
        ]);

        return $this->change($tripFile, function (TripFile $f) use ($data) {
            if ($f->status === TripFileStatus::Finished) {
                throw new \DomainException('Ce voyage est terminé : il ne s\'annule plus.');
            }
            if ($data['refund_cents'] > $f->paid_cents) {
                throw new \DomainException('Le client a payé '.self::euros($f->paid_cents).', pas plus.');
            }
            $f->update(['cancelled_by' => $data['by'], 'cancel_reason' => $data['reason'], 'cancelled_on' => today(), 'refund_cents' => $data['refund_cents'], 'refunded_on' => null]);
            ActivityLog::record('trip.cancelled', $f, null, $data);
        });
    }

    public function resume(TripFile $tripFile)
    {
        return $this->change($tripFile, function (TripFile $f) {
            if ($f->status !== TripFileStatus::Cancelled) {
                return;
            }
            if ($f->refunded_on && $f->refund_cents > 0) {
                throw new \DomainException('Le client a déjà été remboursé : créez un nouveau dossier pour son nouveau voyage.');
            }
            $f->update(['cancelled_by' => null, 'cancel_reason' => null, 'cancelled_on' => null, 'refund_cents' => 0, 'refunded_on' => null]);
            ActivityLog::record('trip.resumed', $f);
        }, cancelled: true);
    }

    /** Le remboursement est parti chez le client, ou finalement non (`done` faux). */
    public function refund(Request $request, TripFile $tripFile)
    {
        $done = $request->validate(['done' => ['required', 'boolean']])['done'];

        return $this->change($tripFile, function (TripFile $f) use ($done) {
            if ($f->status !== TripFileStatus::Cancelled || $f->refund_cents === 0) {
                throw new \DomainException('Ce dossier n\'a rien à rembourser.');
            }
            if ((bool) $f->refunded_on === $done) {
                return;
            }
            $f->update(['refunded_on' => $done ? today() : null]);
            ActivityLog::record($done ? 'trip.refunded' : 'trip.refund_undone', $f, null, ['refund_cents' => $f->refund_cents]);
        }, cancelled: true);
    }

    /** Actions sur une sélection : confier à quelqu'un, supprimer. Un dossier payé ne se supprime pas, il s'annule. */
    public function bulk(Request $request)
    {
        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:200'],
            'ids.*' => ['integer'],
            'action' => ['required', Rule::in(['assign', 'delete'])],
            'owner_id' => ['required_if:action,assign', 'integer', Rule::exists('users', 'id')->where('active', true)],
        ]);
        $files = TripFile::query()->visibleTo($request->user())->whereKey($data['ids'])->with('contact')->get();
        foreach ($files as $f) {
            $this->authorize('delete', $f); // les deux actions sont réservées aux administrateurs (3.3)
        }

        $done = 0;
        $kept = [];
        DB::transaction(function () use ($files, $data, &$done, &$kept) {
            $owner = $data['action'] === 'assign' ? User::find($data['owner_id']) : null;
            foreach ($files as $f) {
                if ($owner) {
                    if ($f->owner_id !== $owner->id) {
                        $f->update(['owner_id' => $owner->id]);
                        ActivityLog::record('trip.assigned', $f, null, ['name' => $owner->name]);
                    }
                    $done++;
                } elseif (self::discard($f)) {
                    $done++;
                } else {
                    $kept[] = $f->contact->fullName();
                }
            }
        });

        return ['done' => $done, 'kept' => $kept];
    }

    /** Efface un dossier sans paiement ; le devis et la demande dont il vient redeviennent ouverts. */
    private static function discard(TripFile $file): bool
    {
        $f = TripFile::lockForUpdate()->findOrFail($file->id);
        if ($f->payments()->exists() || $f->paid_cents > 0 || $f->commissionLines()->exists()) {
            return false;
        }
        ActivityLog::record('trip.deleted', $f, null, ['reference' => $f->reference]);
        $f->quote?->reopen();
        $f->travelRequest?->reopenAfterSale($f->quote_id ? RequestStage::QuoteSent : RequestStage::InDiscussion);
        $f->delete();
        ActivityLog::forget(TripFile::class, [$f->id]);

        return true;
    }

    /**
     * Toute écriture passe ici : droits, verrou, état recalculé, puis le dossier à jour. Un dossier annulé
     * ne bouge plus tant qu'on ne le reprend pas.
     */
    private function change(TripFile $file, callable $work, array $extra = [], bool $cancelled = false)
    {
        $this->authorize('update', $file);
        try {
            DB::transaction(function () use ($file, $work, $cancelled) {
                $f = TripFile::lockForUpdate()->findOrFail($file->id);
                if ($f->status === TripFileStatus::Cancelled && ! $cancelled) {
                    throw new \DomainException('Ce voyage est annulé : reprenez-le pour le modifier.');
                }
                $work($f);
                $f->sync();
            });
        } catch (\DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json(self::payload($file->fresh()) + $extra);
    }

    public static function euros(int $cents): string
    {
        return number_format($cents / 100, $cents % 100 ? 2 : 0, ',', "\u{202F}")."\u{A0}€";
    }

    /** Ce qui s'est passé, en clair. Null pour ce qui n'apprend rien (chaque champ d'un voyageur). */
    public static function label(ActivityLog $l): ?string
    {
        $a = $l->after ?? [];
        $b = $l->before ?? [];
        $day = fn (?string $d) => $d ? implode('/', array_reverse(explode('-', $d))) : '—';
        $trip = fn () => implode(' · ', array_filter([
            ($b['destination'] ?? null) !== ($a['destination'] ?? null) ? 'Voyage : '.$b['destination'].' → '.$a['destination'] : null,
            ($b['total_cents'] ?? 0) !== ($a['total_cents'] ?? 0) ? 'Prix : '.self::euros($b['total_cents']).' → '.self::euros($a['total_cents']) : null,
            [$b['departure_on'] ?? null, $b['return_on'] ?? null] !== [$a['departure_on'] ?? null, $a['return_on'] ?? null]
                ? 'Dates : '.$day($b['departure_on'] ?? null).' au '.$day($b['return_on'] ?? null).' → '.$day($a['departure_on'] ?? null).' au '.$day($a['return_on'] ?? null) : null,
        ]));
        $who = ($a['name'] ?? '') ?: 'sans nom';

        return match ($l->action) {
            'trip.created' => ($a['without_quote'] ?? false) ? 'Dossier créé sans devis' : 'Dossier créé, devis accepté',
            'trip.status' => ['en_attente' => 'Dossier de nouveau en attente', 'confirme' => 'Dossier confirmé', 'solde' => 'Dossier soldé', 'termine' => 'Voyage terminé'][$a['status'] ?? ''] ?? null,
            'trip.updated' => $trip() ?: null,
            'trip.assigned' => 'Dossier confié à '.$who,
            'trip.cancelled' => 'Voyage annulé par '.(($a['by'] ?? null) === 'agence' ? 'l\'agence' : 'le client').(filled($a['reason'] ?? null) ? ' : '.$a['reason'] : ''),
            'trip.resumed' => 'Voyage repris',
            'trip.refunded' => 'Remboursement fait : '.self::euros($a['refund_cents']),
            'trip.refund_undone' => 'Remboursement remis à faire',
            'trip.passports_purged' => 'Passeports effacés, 6 mois après le retour',
            'payment.added' => 'Paiement reçu : '.self::euros($a['amount_cents']),
            'payment.updated' => $b['amount_cents'] === $a['amount_cents'] ? 'Paiement corrigé : '.self::euros($a['amount_cents']) : 'Paiement corrigé : '.self::euros($b['amount_cents']).' → '.self::euros($a['amount_cents']),
            'payment.deleted' => 'Paiement supprimé : '.self::euros($b['amount_cents']),
            'traveler.added' => 'Voyageur ajouté',
            'traveler.restored' => 'Voyageur remis : '.$who,
            'traveler.removed' => 'Voyageur retiré : '.$who,
            'traveler.passport_viewed' => 'Passeport affiché : '.$who,
            'trip.partner_linked' => $who.($a['role'] === 'envoie' ? ' a envoyé le client' : ' organise le voyage'),
            'trip.partner_removed' => 'Agence retirée : '.$who,
            'document.added' => isset($a['count']) ? $a['count'].' documents ajoutés' : 'Document ajouté : '.$who,
            'document.removed' => isset($a['count']) ? $a['count'].' documents supprimés' : 'Document supprimé : '.$who,
            'document.restored' => isset($a['count']) ? $a['count'].' documents remis' : 'Document remis : '.$who,
            'document.replaced' => 'Fichier remplacé : '.$who,
            'document.moved' => 'Document venu de la fiche client : '.$who,
            'document.returned' => 'Document remis sur la fiche : '.$who,
            'contact.passports_purged' => ($a['count'] ?? 1) > 1 ? 'Passeports effacés, 6 mois sans voyage' : 'Passeport effacé, 6 mois sans voyage',
            'document.passport_viewed' => 'Copie du passeport ouverte : '.$who,
            default => null,
        };
    }

    private static function history(TripFile $f): Collection
    {
        $logs = ActivityLog::query()->where('subject_type', $f->getMorphClass())->where('subject_id', $f->id)
            ->where('action', '!=', 'traveler.updated')->latest('id')->limit(30)->get()
            ->reject(fn (ActivityLog $l) => (($l->after['type'] ?? null) === Document::SUPPLIER_INVOICE || ($l->after['private'] ?? false)) && ! auth()->user()?->isAdmin());
        $messages = $f->messages()->latest('id')->limit(30)->get();
        $names = User::query()->whereIn('id', $logs->toBase()->merge($messages)->pluck('user_id')->filter()->unique())->pluck('name', 'id');

        return $logs->toBase()->map(fn (ActivityLog $l) => [
            'id' => $l->id, 'label' => self::label($l), 'at' => $l->created_at?->toIso8601String(), 'by' => $names[$l->user_id] ?? null,
        ])->filter(fn ($h) => $h['label'] !== null)->concat($messages->toBase()->map(fn (Exchange $e) => [
            'id' => 'e'.$e->id, 'label' => $e->subject, 'message' => $e->body, 'at' => $e->occurred_at->toIso8601String(), 'by' => $names[$e->user_id] ?? null,
        ]))->sortByDesc(fn ($h) => strtotime($h['at'] ?? '') ?: 0)->take(30)->values();
    }
}
