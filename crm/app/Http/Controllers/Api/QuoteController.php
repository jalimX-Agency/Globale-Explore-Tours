<?php

namespace App\Http\Controllers\Api;

use App\Enums\QuoteStatus;
use App\Enums\RequestStage;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Exchange;
use App\Models\Quote;
use App\Models\QuoteLine;
use App\Models\TravelRequest;
use App\Services\QuotePdf;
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
            'client_address' => $draft ? $contact->address : $q->client_address,
            'contact' => ['id' => $contact->id, 'civility' => $contact->civility, 'last_name' => $contact->last_name, 'name' => $contact->fullName(), 'email' => $contact->email],
            'request' => ['id' => $request->id, 'stage' => $request->stage->value, 'open' => $request->stage->isActive()],
            'has_bank_details' => filled(config('agency.iban')),
            'filename' => QuotePdf::filename($q),
        ];
    }

    public function index(Request $request)
    {
        $this->authorize('viewAny', Quote::class);
        $base = fn () => Quote::query()->latestVersion()
            ->whereHas('travelRequest', fn ($r) => $r->visibleTo($request->user())->live());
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
            ],
        ];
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
        }), 50, fn ($e) => $e instanceof \Illuminate\Database\UniqueConstraintViolationException);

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
