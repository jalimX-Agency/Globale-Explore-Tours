<?php

namespace App\Http\Controllers\Api;

use App\Enums\ContactSource;
use App\Enums\QuoteStatus;
use App\Enums\RequestStage;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Exchange;
use App\Models\Quote;
use App\Models\QuoteLine;
use App\Models\TravelRequest;
use App\Services\BankAccount;
use App\Services\EmailTemplates;
use App\Services\QuotePdf;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class QuoteController extends Controller
{
    /** Ce qu'une ligne de liste ou une fiche client montre d'un devis. */
    public static function summary(Quote $q): array
    {
        return [
            'id' => $q->id,
            'travel_request_id' => $q->travel_request_id,
            'reference' => $q->reference,
            'version' => $q->version,
            'status' => $q->currentStatus()->value,
            'subject' => $q->subject,
            'total_cents' => $q->total_cents,
            'valid_until' => $q->validUntil()->toDateString(),
            'sent_at' => $q->sent_at?->toIso8601String(),
            'closed_at' => $q->closed_at?->toIso8601String(),
            'refusal_reason' => $q->refusal_reason,
            'schedule' => $q->schedule(),
        ];
    }

    private static function payload(Quote $q): array
    {
        $q->loadMissing(['lines', 'travelRequest.contact']);
        $request = $q->travelRequest;
        $contact = $request->contact;
        $draft = $q->status === QuoteStatus::Draft;

        return self::summary($q) + [
            'is_latest' => $q->isLatest(),
            'destination' => $q->destination,
            'departure_on' => $q->departure_on?->toDateString(),
            'return_on' => $q->return_on?->toDateString(),
            'travelers_count' => $q->travelers_count,
            'program' => $q->program,
            'validity_days' => $q->validity_days,
            'issued_on' => $q->issuedOn()->toDateString(),
            'lines' => $q->lines->map(fn (QuoteLine $l) => $l->only(['label', 'quantity', 'unit_price_cents', 'vat_rate']))->values(),
            'client_name' => $draft ? $contact->fullName() : $q->client_name,
            'client_details' => $draft ? $contact->printedDetails() : $q->client_address,
            'contact' => ['id' => $contact->id, 'civility' => $contact->civility, 'last_name' => $contact->last_name, 'name' => $contact->fullName(), 'email' => $contact->email, 'phone' => $contact->phone, 'address' => $contact->address, 'country' => $contact->country, 'language' => $contact->language],
            'request' => ['id' => $request->id, 'stage' => $request->stage->value, 'open' => $request->stage->isActive(), 'goes_with_draft' => $draft && $request->goesWithDraft()],
            'has_bank_details' => BankAccount::current() !== null,
            'filename' => QuotePdf::filename($q),
            // Le texte proposé pour l'envoyer, dans la langue du client.
            'mail' => $draft ? EmailTemplates::filled(['devis' => EmailTemplates::quoteValues($q)])['devis'][$contact->language] ?? null : null,
        ];
    }

    public function index(Request $request)
    {
        $this->authorize('viewAny', Quote::class);
        $base = fn () => Quote::query()->latestVersion()
            ->whereHas('travelRequest', fn ($r) => $r->visibleTo($request->user())->broughtBy($request->user(), $request->query('apporteur'))->live());
        $filters = [
            'tous' => fn ($q) => $q,
            'brouillon' => fn ($q) => $q->where('status', QuoteStatus::Draft),
            'relance' => fn ($q) => $q->toFollowUp(),
            'envoye' => fn ($q) => $q->pending(),
            'accepte' => fn ($q) => $q->where('status', QuoteStatus::Accepted),
            'refuse' => fn ($q) => $q->where('status', QuoteStatus::Refused),
            'expire' => fn ($q) => $q->expired(),
        ];
        $filter = $filters[(string) $request->query('filter', 'tous')] ?? $filters['tous'];

        $page = $filter($base())->with('travelRequest.contact')->latest('id')->paginate(50);
        $due = Quote::query()->whereKey($page->getCollection()->modelKeys())->toFollowUp()->pluck('id')->flip();

        return [
            'data' => $page->getCollection()->map(fn (Quote $q) => self::summary($q) + [
                'contact_name' => $q->travelRequest->contact->fullName(),
                'destination' => $q->destination,
                'to_follow_up' => $due->has($q->id),
            ])->values(),
            'meta' => [
                'page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(),
                'counts' => array_map(fn ($f) => $f($base())->count(), $filters),
                'apporteur' => Apporteur::chosen($request->user(), $request->query('apporteur')),
            ],
        ];
    }

    /** « Pour quel client ? » : les fiches, leurs voyages en discussion et le devis de chacun. */
    public function clients(Request $request)
    {
        $this->authorize('viewAny', Contact::class);
        $term = trim(mb_substr((string) $request->query('q'), 0, 100));

        $found = Contact::query()->visibleTo($request->user())->whereNull('archived_at')
            ->when($term !== '', fn ($q) => $q->search($term))
            ->with([
                'travelRequests' => fn ($r) => $r->latest('id'),
                'travelRequests.quotes' => fn ($q) => $q->latest('version')->latest('id'),
            ])
            ->latest('updated_at')->latest('id')->limit(21)->get();

        return [
            'data' => $found->take(20)->map(fn (Contact $c) => [
                'id' => $c->id,
                'name' => $c->fullName(),
                'reach' => $c->email ?: $c->phone,
                'returning' => $c->travelRequests->isNotEmpty(),
                'trips' => $c->travelRequests->filter(fn ($r) => $r->stage->isActive())->map(fn ($r) => [
                    'request_id' => $r->id,
                    'destination' => $r->destination,
                    'quote' => ($q = $r->quotes->first()) ? ['id' => $q->id, 'status' => $q->currentStatus()->value] : null,
                ])->values(),
            ])->values(),
            'more' => $found->count() > 20,
        ];
    }

    /**
     * Un devis en partant du client : sa fiche s'il est nouveau, le voyage et le devis naissent ensemble,
     * ou pas du tout. Recommencer après une coupure rouvre le même voyage au lieu d'en ajouter un.
     */
    public function start(Request $request)
    {
        $data = $request->validate([
            'contact_id' => ['nullable', 'integer'],
            'destination' => ['required', 'string', 'max:255'],
            'source' => ['nullable', Rule::in(ContactSource::typed())],
        ]);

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

            $same = fn (?string $d) => Contact::searchable(trim((string) $d));
            $travelRequest = $contact->travelRequests()->latest('id')->get()
                ->first(fn ($r) => $r->stage->isActive() && $same($r->destination) === $same($data['destination']));
            if (! $travelRequest) {
                $this->authorize('create', TravelRequest::class);
                $travelRequest = TravelRequestController::open($contact, [
                    'destination' => $data['destination'], 'source' => $data['source'] ?? null,
                ], withQuote: true);
            }

            $response = $this->store($travelRequest);
            DB::commit();

            return $response;
        } catch (\Throwable $e) {
            DB::rollBack();
            throw $e;
        }
    }

    /** Un brouillon ouvert par erreur ; ce qui est parti chez un client ne se supprime jamais. */
    public function destroy(Quote $quote)
    {
        $this->authorize('delete', $quote);

        return $this->attempt(function () use ($quote) {
            DB::transaction(fn () => self::discard($quote) ?: throw new \DomainException('Ce devis est déjà parti : il ne se supprime plus.'));

            return ['deleted' => true];
        });
    }

    /** Efface un brouillon, et le voyage ajouté pour lui seul. Faux si le devis est déjà parti. */
    private static function discard(Quote $quote): bool
    {
        $q = Quote::lockForUpdate()->findOrFail($quote->id);
        if ($q->status !== QuoteStatus::Draft) {
            return false;
        }
        $request = $q->travelRequest;
        $alone = $request->goesWithDraft();
        self::log('quote.deleted', $q);
        $q->delete();
        if ($alone) {
            $request->delete();
            ActivityLog::record('request.deleted', $request);
            ActivityLog::forget(TravelRequest::class, [$request->id]);
        }

        return true;
    }

    /** Actions sur une sélection de devis : reporter la relance, supprimer les brouillons. */
    public function bulk(Request $request)
    {
        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:200'],
            'ids.*' => ['integer'],
            'action' => ['required', Rule::in(['follow_up', 'delete'])],
            'next_follow_up_at' => ['required_if:action,follow_up', 'date'],
        ]);
        $quotes = Quote::query()->whereIn('id', $data['ids'])->whereHas('travelRequest', fn ($r) => $r->visibleTo($request->user()))
            ->with('travelRequest')->get();
        // Tout est vérifié avant la première écriture.
        foreach ($quotes as $quote) {
            $this->authorize($data['action'] === 'delete' ? 'delete' : 'update', $quote);
        }

        $done = 0;
        $kept = [];
        DB::transaction(function () use ($quotes, $data, &$done, &$kept) {
            foreach ($quotes as $quote) {
                if ($data['action'] === 'delete') {
                    self::discard($quote) ? $done++ : $kept[] = $quote->reference;

                    continue;
                }
                $r = $quote->travelRequest->fresh();
                if (! $r->stage->isActive()) {
                    continue;
                }
                $before = $r->only('next_follow_up_at');
                $r->update(['next_follow_up_at' => $data['next_follow_up_at']]);
                ActivityLog::record('request.updated', $r, $before, $r->only('next_follow_up_at'));
                $done++;
            }
            if ($data['action'] === 'follow_up') {
                // Un devis qui expire demain reste à relancer, quelle que soit la date choisie.
                $kept = Quote::query()->whereKey($quotes->modelKeys())->toFollowUp()->pluck('reference')->all();
            }
        });

        return ['done' => $done, 'kept' => $kept];
    }

    /** Prépare le devis d'une demande ; un second clic rouvre le même au lieu d'en créer un autre. */
    public function store(TravelRequest $travelRequest)
    {
        $this->authorize('update', $travelRequest);

        // Deux devis créés au même instant peuvent viser le même numéro : le second essai prend le suivant.
        [$quote, $created] = retry(3, fn () => DB::transaction(function () use ($travelRequest) {
            $r = TravelRequest::lockForUpdate()->findOrFail($travelRequest->id);
            if ($existing = $r->quotes()->latest('version')->latest('id')->first()) {
                return [$existing, false];
            }
            abort_unless($r->stage->isActive(), 422, 'Cette demande est fermée : rouvrez-la pour préparer un devis.');
            $quote = $r->quotes()->create([
                'subject' => $r->destination ? 'Séjour : '.mb_substr($r->destination, 0, 240) : '',
                'destination' => $r->destination,
                'departure_on' => $r->desired_start,
                'return_on' => $r->desired_end,
                'travelers_count' => $r->travelers_count ?? 1,
                'created_by' => auth()->id(),
            ]);
            foreach ([['Séjour', $quote->travelers_count], ['Assurance voyage', $quote->travelers_count], ['Frais divers', 1]] as $i => [$label, $quantity]) {
                $quote->lines()->create(['label' => $label, 'quantity' => $quantity, 'position' => $i]);
            }

            return [$quote, true];
        }), 50, fn ($e) => $e instanceof UniqueConstraintViolationException);

        if ($created) {
            self::log('quote.created', $quote);
        }

        return response()->json(self::payload($quote->fresh()), $created ? 201 : 200);
    }

    public function show(Quote $quote)
    {
        $this->authorize('view', $quote);

        return self::payload($quote);
    }

    public function update(Request $request, Quote $quote)
    {
        $this->authorize('update', $quote);
        $data = $request->validate([
            'subject' => ['present', 'nullable', 'string', 'max:255'],
            'departure_on' => ['present', 'nullable', 'date'],
            'return_on' => ['present', 'nullable', 'date'],
            'travelers_count' => ['required', 'integer', 'min:1', 'max:200'],
            'program' => ['present', 'nullable', 'string', 'max:8000'],
            'validity_days' => ['required', 'integer', 'min:1', 'max:90'],
            'lines' => ['present', 'array', 'max:40'],
            'lines.*.label' => ['present', 'nullable', 'string', 'max:255'],
            'lines.*.quantity' => ['required', 'integer', 'min:1', 'max:999'],
            'lines.*.unit_price_cents' => ['required', 'integer', 'min:-100000000', 'max:100000000'], // une remise est négative
            'lines.*.vat_rate' => ['required', Rule::in(Quote::VAT_RATES)],
        ]);

        return $this->attempt(function () use ($quote, $data) {
            DB::transaction(function () use ($quote, $data) {
                $q = Quote::lockForUpdate()->findOrFail($quote->id);
                if ($q->status !== QuoteStatus::Draft) {
                    throw new \DomainException('Ce devis est déjà parti : créez une nouvelle version pour le changer.');
                }
                $before = $q->only(['total_cents']);
                $q->update(['subject' => $data['subject'] ?? ''] + collect($data)->except(['subject', 'lines'])->all());
                $q->lines()->delete();
                foreach (array_values($data['lines']) as $i => $line) {
                    $q->lines()->create(['label' => $line['label'] ?? '', 'position' => $i] + $line);
                }
                $q->recalculateTotal();
                self::log('quote.updated', $q, $before);
            });

            return self::payload($quote->fresh());
        });
    }

    /** Le PDF ; avec ?envoi=1, seulement si le devis est complet et n'est pas encore parti. */
    public function pdf(Request $request, Quote $quote)
    {
        $this->authorize('view', $quote);
        if ($request->boolean('envoi')) {
            if ($quote->status !== QuoteStatus::Draft) {
                return response()->json(['message' => 'Ce devis est déjà parti.'], 422);
            }
            if ($missing = $quote->missing()) {
                return response()->json(['message' => reset($missing)], 422);
            }
        }

        return response(QuotePdf::render($quote), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'inline; filename="'.QuotePdf::filename($quote).'"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    /** Le devis est chez le client : envoyé par email depuis le CRM (`to`), ou remis autrement. */
    public function sent(Request $request, Quote $quote)
    {
        $this->authorize('update', $quote);
        $data = $request->validate([
            'to' => ['nullable', 'email', 'max:255'],
            'subject' => ['nullable', 'string', 'max:255'],
            'message' => ['nullable', 'string', 'max:5000'],
        ]);

        return $this->attempt(function () use ($quote, $data, $request) {
            DB::transaction(function () use ($quote, $data, $request) {
                $quote->markSent();
                $contact = $quote->travelRequest->contact;
                if ($to = $data['to'] ?? null) {
                    Exchange::create([
                        'channel' => 'email', 'subject' => 'Devis '.self::name($quote).' envoyé à '.$to, 'body' => $data['message'] ?? null, 'occurred_at' => now(),
                        'template' => 'devis', 'travel_request_id' => $quote->travel_request_id,
                        'exchangeable_type' => $contact->getMorphClass(), 'exchangeable_id' => $contact->id, 'user_id' => $request->user()->id,
                    ]);
                }
                self::log($to ? 'quote.emailed' : 'quote.marked_sent', $quote, null, $to ? ['to' => $to, 'subject' => $data['subject'] ?? null] : []);
                $contact->forceFill(['last_activity_at' => now()])->save();
            });

            return self::payload($quote->fresh());
        });
    }

    public function accept(Quote $quote)
    {
        $this->authorize('update', $quote);

        return $this->attempt(function () use ($quote) {
            $quote->accept();
            self::log('quote.accepted', $quote);

            return self::payload($quote->fresh());
        });
    }

    public function refuse(Request $request, Quote $quote)
    {
        $this->authorize('update', $quote);
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        return $this->attempt(function () use ($quote, $data) {
            $quote->refuse($data['reason']);
            self::log('quote.refused', $quote, null, ['reason' => $data['reason']]);

            return self::payload($quote->fresh());
        });
    }

    /** RG15 : un brouillon V+1 recopié. S'il existe déjà, c'est lui qui s'ouvre. */
    public function version(Quote $quote)
    {
        $this->authorize('update', $quote);

        return $this->attempt(function () use ($quote) {
            [$next, $created] = DB::transaction(function () use ($quote) {
                $r = TravelRequest::lockForUpdate()->findOrFail($quote->travel_request_id);
                $latest = Quote::where('reference', $quote->reference)->latest('version')->first();
                if ($latest->status === QuoteStatus::Draft) {
                    return [$latest, false];
                }
                if (! $r->stage->isActive() || $latest->status === QuoteStatus::Accepted) {
                    throw new \DomainException($r->stage === RequestStage::Lost ? 'La demande est classée « Perdu » : rouvrez-la d\'abord.' : 'La demande est gagnée : le devis ne change plus.');
                }

                return [$latest->newVersion(), true];
            });
            if ($created) {
                self::log('quote.version', $next);
            }

            return self::payload($next->fresh());
        });
    }

    private static function name(Quote $q): string
    {
        return $q->reference.($q->version > 1 ? ' (version '.$q->version.')' : '');
    }

    private static function log(string $action, Quote $q, ?array $before = null, array $extra = []): void
    {
        ActivityLog::record($action, $q, $before, ['name' => self::name($q), 'total_cents' => $q->total_cents] + $extra);
    }

    private function attempt(callable $work)
    {
        try {
            return response()->json($work());
        } catch (\DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
    }
}
