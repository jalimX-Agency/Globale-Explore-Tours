<?php

namespace App\Http\Controllers\Api;

use App\Enums\QuoteStatus;
use App\Enums\RequestStage;
use App\Enums\TripFileStatus;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\Document;
use App\Models\Exchange;
use App\Models\Quote;
use App\Models\Task;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Services\BankAccount;
use App\Services\EmailTemplates;
use App\Services\Notices;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Écrire à un client : ce que la fenêtre propose, puis ce qui est vraiment parti. */
class MessageController extends Controller
{
    private const SENT = ['email' => 'Email envoyé', 'whatsapp' => 'WhatsApp envoyé'];

    /** @return array{0: Quote|null, 1: TripFile|null, 2: TravelRequest|null} de quoi parle le message */
    private static function about(Request $request, Contact $contact): array
    {
        $quotes = fn () => Quote::query()->whereHas('travelRequest', fn ($r) => $r->where('contact_id', $contact->id));
        if ($id = $request->integer('trip_file_id')) {
            return [null, $contact->tripFiles()->findOrFail($id), null];
        }
        if ($id = $request->integer('quote_id')) {
            return [$quotes()->findOrFail($id), null, null];
        }
        if ($id = $request->integer('request_id')) {
            return [null, null, $contact->travelRequests()->findOrFail($id)];
        }

        return [null, null, null];
    }

    public function compose(Request $request, Contact $contact)
    {
        $this->authorize('update', $contact);
        abort_if($contact->archived_at !== null, 422, 'Cette fiche est archivée : restaurez-la d\'abord.');
        [$quote, $trip, $asked] = self::about($request, $contact);
        if (! $quote && ! $trip && ! $asked) {
            // Ouvert depuis la fiche : le devis qui attend une réponse, sinon le dernier voyage.
            $quote = Quote::query()->pending()->latestVersion()->whereHas('travelRequest', fn ($r) => $r->where('contact_id', $contact->id))->latest('id')->first();
            $trip = $quote ? null : $contact->tripFiles()->where('status', '!=', TripFileStatus::Cancelled)->latest('id')->first();
        }

        $values = match (true) {
            $quote !== null => $quote->currentStatus() === QuoteStatus::Sent ? ['relance' => EmailTemplates::quoteValues($quote)] : [],
            $trip !== null => collect(self::fitting($trip))->mapWithKeys(fn ($k) => [$k => EmailTemplates::tripValues($trip, $k)])->all(),
            default => [],
        };
        // Ce client a encore l'ancien compte et doit payer.
        if (($quote || $trip) && BankAccount::holdersOfOld($contact->id)->contains('told_at', null)) {
            $values['compte'] = $quote ? EmailTemplates::quoteValues($quote) : EmailTemplates::tripValues($trip, 'compte');
        }
        $sent = Exchange::query()->whereMorphedTo('exchangeable', $contact)->whereNotNull('template')
            ->when($trip, fn ($q) => $q->where('trip_file_id', $trip->id))->when($quote ?? $asked, fn ($q) => $q->where('travel_request_id', $quote?->travel_request_id ?? $asked->id))
            ->oldest('id')->get()->keyBy('template');

        return [
            'contact' => $contact->only(['id', 'email', 'phone', 'whatsapp', 'language']) + ['name' => Notices::name($contact), 'first_name' => EmailTemplates::firstName($contact)],
            'quote_id' => $quote?->id,
            'trip_file_id' => $trip?->id,
            'request_id' => $asked?->id,
            'documents' => $trip ? $trip->documents->load('author:id,name')->filter(fn (Document $d) => $d->isForClient())->map(fn (Document $d) => DocumentController::shape($d))->values() : [],
            'subject' => $quote?->destination ?? $trip?->circuit ?? $asked?->destination,
            'best' => array_key_first($values),
            'templates' => collect(EmailTemplates::filled($values))->map(fn ($texts, $key) => [
                'key' => $key, 'name' => EmailTemplates::ALL[$key][0], 'texts' => $texts, 'sent_at' => $sent->get($key)?->occurred_at->toIso8601String(),
            ])->values(),
            'reminders' => self::reminders($quote, self::openRequest($contact, $quote, $trip, $asked) !== null, $trip !== null),
        ];
    }

    /** Les modèles qui ont un sens pour ce dossier aujourd'hui, le plus utile d'abord. @return string[] */
    private static function fitting(TripFile $f): array
    {
        if ($f->status === TripFileStatus::Cancelled) {
            return [];
        }
        $todo = $f->todo();
        if ($f->isPast()) {
            return array_values(array_filter([$todo['code'] === 'unpaid' ? 'solde' : null, $f->status === TripFileStatus::Finished ? 'merci' : null]));
        }
        $can = array_filter([
            'acompte' => $todo['code'] === 'deposit' && ! $todo['all_now'],
            'solde' => $f->balanceCents() > 0 && ($todo['code'] !== 'deposit' || $todo['all_now']),
            'voyageurs' => EmailTemplates::missingFromTravelers($f) !== '',
            'documents' => $f->documents->contains(fn (Document $d) => $d->isForClient()),
            'confirme' => in_array($f->status, [TripFileStatus::Confirmed, TripFileStatus::Paid], true),
        ]);
        $best = match ($todo['code']) {
            'deposit' => $todo['all_now'] ? 'solde' : 'acompte',
            'travelers', 'passport' => 'voyageurs',
            'documents' => 'documents',
            'ready', 'documents_missing' => 'confirme',
            default => 'solde',
        };

        return array_values(array_unique([...(isset($can[$best]) ? [$best] : []), ...array_keys($can)]));
    }

    /** La demande ouverte dont parle le message : sa date de relance est le rappel. */
    private static function openRequest(Contact $contact, ?Quote $quote, ?TripFile $trip, ?TravelRequest $asked = null): ?TravelRequest
    {
        $request = match (true) {
            $quote !== null => $quote->travelRequest,
            $trip !== null => null,
            $asked !== null => $asked,
            default => $contact->travelRequests()->whereNotIn('stage', [RequestStage::Won, RequestStage::Lost])->orderByRaw('next_follow_up_at is null, next_follow_up_at')->first(),
        };

        return $request?->stage->isActive() ? $request : null;
    }

    /** Quand revenir vers le client s'il ne répond pas. Une demande ouverte a toujours une date (RG8). */
    private static function reminders(?Quote $quote, bool $open, bool $trip): array
    {
        $options = [1 => 'demain', 3 => 'dans 3 jours', 7 => 'dans 1 semaine'];
        $list = collect($options)->mapWithKeys(fn ($label, $n) => [today()->addDays($n)->toDateString() => $label]);
        $default = $open || $trip ? today()->addDays(3)->toDateString() : null;
        if ($quote && $quote->currentStatus() === QuoteStatus::Sent) {
            $last = $quote->valid_until;
            $list = $list->filter(fn ($label, $day) => $day < $last->toDateString());
            if ($last->gt(today())) {
                $list[$last->toDateString()] = 'le '.$last->format('d/m').', dernier jour du devis';
            } else {
                $list[today()->addDay()->toDateString()] = 'demain';
            }
            $default = $list->keys()->last();
        }

        return ['options' => $list->map(fn ($label, $day) => ['value' => $day, 'label' => $label])->values(), 'default' => $default, 'optional' => ! $open];
    }

    /** Le message est parti : il rejoint l'historique, et le rappel se planifie. Le même envoi (`uid`) ne compte qu'une fois. */
    public function store(Request $request, Contact $contact)
    {
        $this->authorize('update', $contact);
        $data = $request->validate([
            'uid' => ['required', 'string', 'max:60'],
            'channel' => ['required', Rule::in(array_keys(self::SENT))],
            'template' => ['required', Rule::in(['libre', ...array_keys(EmailTemplates::ALL)])],
            'subject' => ['nullable', 'string', 'max:255'],
            'message' => ['required', 'string', 'max:6000'],
            'remind_on' => ['nullable', 'date_format:Y-m-d', 'after:today'],
            'document_ids' => ['array', 'max:50'],
            'document_ids.*' => ['integer'],
        ]);
        [$quote, $trip, $asked] = self::about($request, $contact);
        $attached = $trip?->documents()->whereIn('type', Document::FOR_CLIENT)->whereKey($data['document_ids'] ?? [])->get() ?? collect();

        DB::transaction(function () use ($data, $contact, $quote, $trip, $asked, $request, $attached) {
            $known = Exchange::query()->where('uid', $data['uid'])->exists();
            if ($known) {
                return;
            }
            $open = self::openRequest($contact, $quote, $trip, $asked);
            Exchange::create([
                'uid' => $data['uid'], 'channel' => $data['channel'], 'template' => $data['template'],
                'subject' => self::SENT[$data['channel']].' : '.Exchange::templateName($data['template']),
                'body' => ($data['channel'] === 'email' && filled($data['subject'] ?? null) ? "Objet : {$data['subject']}\n\n" : '').$data['message']
                    .($attached->isEmpty() ? '' : "\n\nPièces jointes : ".$attached->pluck('name')->implode(', ')),
                'occurred_at' => now(), 'user_id' => $request->user()->id,
                'exchangeable_type' => $contact->getMorphClass(), 'exchangeable_id' => $contact->id,
                'travel_request_id' => $quote?->travel_request_id ?? $asked?->id ?? $open?->id, 'trip_file_id' => $trip?->id,
            ]);
            $attached->each->update(['sent_at' => now(), 'client_has_old' => false]);
            $contact->forceFill(['last_activity_at' => now()])->save();
            $open?->touched(RequestStage::ToContact);
            self::remind($contact, $open, $trip, $data['remind_on'] ?? null, $data['template'], $request->user()->id);
        });

        return response()->noContent();
    }

    /** Une demande ouverte porte déjà sa relance ; pour un voyage vendu, le rappel est une tâche de la personne qui écrit. */
    private static function remind(Contact $contact, ?TravelRequest $open, ?TripFile $trip, ?string $day, string $template, int $userId): void
    {
        if ($open) {
            if ($day) {
                $before = $open->only('next_follow_up_at');
                $open->update(['next_follow_up_at' => $day.' 09:00']);
                ActivityLog::record('request.updated', $open, $before, $open->only('next_follow_up_at'));
            }

            return;
        }
        $about = $trip ?? $contact;
        Task::query()->whereMorphedTo('taskable', $about)->where('origin', 'automatique')->where('status', 'a_faire')->where('owner_id', $userId)->delete();
        if ($day) {
            Task::create([
                'title' => 'Relancer '.Notices::name($contact).($template === 'libre' ? '' : ' : '.mb_strtolower(Exchange::templateName($template))),
                'due_at' => $day.' 09:00', 'owner_id' => $userId, 'origin' => 'automatique',
                'taskable_type' => $about->getMorphClass(), 'taskable_id' => $about->getKey(),
            ]);
        }
    }
}
