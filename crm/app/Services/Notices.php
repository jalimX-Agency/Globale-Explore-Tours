<?php

namespace App\Services;

use App\Enums\QuoteStatus;
use App\Enums\RequestStage;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\Exchange;
use App\Models\SiteMessage;
use App\Models\Task;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Ce qui mérite l'attention de quelqu'un (RG9, 6.12). Rien n'est stocké : une notification se déduit de l'état
 * des fiches, et disparaît d'elle-même quand la chose est faite. Seule la lecture s'enregistre, par `key` ; une
 * nouvelle échéance donne une nouvelle clé, donc une notification de nouveau non lue.
 */
final class Notices
{
    /** Les demandes, messages et ventes restent affichés ce nombre de jours. */
    private const NEWS_DAYS = 7;

    /** Rien ne dit qu'un rapport demandé a été envoyé : la notification reste assez longtemps pour ne pas se perdre. */
    private const REPORT_DAYS = 30;

    public const THANK_AFTER_DAYS = 7;

    public const THANK_UNTIL_DAYS = 30;

    /** @return Collection<int, array> la plus récente d'abord */
    public static function for(User $user): Collection
    {
        $all = self::due($user)->concat(self::news($user));
        $read = DB::table('notification_reads')->where('user_id', $user->id)->pluck('key')->flip();

        return $all->map(fn (array $n) => ['read' => $n['read'] || $read->has($n['key'])] + $n)
            ->sortByDesc(fn ($n) => $n['at']->getTimestamp())->values();
    }

    /** Ce qu'il y a à faire, jusqu'à `until` (maintenant par défaut). `mine` : seulement ce qui revient à cette personne, ou à personne. */
    public static function due(User $user, bool $mine = false, ?Carbon $until = null): Collection
    {
        $own = fn ($q) => $q->when($mine && $user->isAdmin(), fn ($q) => $q->where(fn ($w) => $w->whereNull('owner_id')->orWhere('owner_id', $user->id)));

        return collect()
            ->concat(self::balances($own(TripFile::query()->visibleTo($user))))
            ->concat(self::followUps($own(TravelRequest::query()->visibleTo($user)), $until ?? now()))
            ->concat(self::tasks($user, $until ?? now()))
            ->concat(self::thanks($own(TripFile::query()->visibleTo($user))));
    }

    private static function make(string $key, string $kind, string $title, string $detail, \DateTimeInterface $at, array $with = []): array
    {
        return $with + [
            'key' => $key, 'kind' => $kind, 'title' => $title, 'detail' => $detail, 'at' => Carbon::instance($at),
            'late' => false, 'read' => false, 'action' => null, 'target' => null,
        ];
    }

    public static function name(Contact $c): string
    {
        return trim($c->first_name.' '.$c->last_name);
    }

    private static function messaged(string $template, Collection $trips): Collection
    {
        return Exchange::query()->where('template', $template)->whereIn('trip_file_id', $trips->modelKeys())
            ->selectRaw('trip_file_id, max(occurred_at) as last')->groupBy('trip_file_id')->pluck('last', 'trip_file_id')->map(fn ($d) => Carbon::parse($d));
    }

    private static function balances($trips): Collection
    {
        $files = $trips->owing()
            ->with(['contact', 'quote:id,sent_at', 'travelers'])->get();
        $asked = self::messaged('solde', $files);

        return $files->map(function (TripFile $f) use ($asked) {
            $todo = $f->todo();
            if (! in_array($todo['code'], ['balance_late', 'unpaid'], true)) {
                return null;
            }
            $day = Carbon::parse($todo['date'] ?? $f->return_on)->addDay()->setTime(8, 0);
            // Déjà réclamé depuis l'échéance : c'est le rappel choisi à ce moment-là qui prend la suite.
            if ($asked->get($f->id)?->gte($day->copy()->startOfDay())) {
                return null;
            }
            $days = (int) today()->diffInDays($f->departure_on, false);
            $when = match (true) {
                $todo['code'] === 'unpaid' => 'voyage terminé',
                $days > 0 => 'départ dans '.Wording::days($days),
                default => 'en voyage',
            };

            return self::make("solde:{$f->id}:".$day->toDateString(), 'balance', 'Solde en retard : '.Wording::money($todo['amount_cents']),
                self::name($f->contact).' · '.$f->circuit.', '.$when, $day, ['late' => true, 'action' => 'Relancer', 'target' => ['type' => 'trip', 'id' => $f->id]]);
        })->filter()->values();
    }

    /** Les relances dues, et le dernier jour d'un devis même si sa relance était prévue plus tard. */
    private static function followUps($requests, Carbon $until): Collection
    {
        $rows = $requests->live()->whereNotIn('stage', [RequestStage::Won, RequestStage::Lost])
            ->where(fn ($w) => $w->where('next_follow_up_at', '<=', $until)
                ->orWhereHas('quotes', fn ($q) => $q->latestVersion()->where('status', QuoteStatus::Sent)->whereDate('valid_until', today())))
            ->with(['contact', 'quotes' => fn ($q) => $q->latest('version')])->get();
        $today = Exchange::query()->whereIn('travel_request_id', $rows->modelKeys())->whereNotNull('template')
            ->where('occurred_at', '>=', today())->pluck('travel_request_id')->flip();

        // Quelqu'un lui a déjà parlé : ce n'est plus une demande sans réponse.
        $answered = Exchange::query()->where('exchangeable_type', (new Contact)->getMorphClass())->whereIn('exchangeable_id', $rows->pluck('contact_id'))
            ->whereNotNull('user_id')->selectRaw('exchangeable_id, max(occurred_at) as last')->groupBy('exchangeable_id')->pluck('last', 'exchangeable_id');

        return $rows->map(function (TravelRequest $r) use ($today, $answered, $until) {
            $quote = $r->quotes->first(fn ($q) => $q->status === QuoteStatus::Sent);
            $lastDay = $quote?->currentStatus() === QuoteStatus::Sent && $quote->valid_until->isToday();
            $due = $r->next_follow_up_at;
            $isDue = $due?->lte($until) ?? false;
            if (! $isDue && $today->has($r->id)) {
                return null; // dernier jour du devis, mais le client vient d'être relancé
            }
            $who = self::name($r->contact);
            $place = $r->destination ?? 'destination à préciser';
            $target = ['type' => 'contact', 'id' => $r->contact_id];
            if ($quote) {
                $waiting = (int) ($quote->sent_at ?? now())->copy()->startOfDay()->diffInDays(today());
                $title = match (true) {
                    $lastDay => 'Devis valable jusqu\'à aujourd\'hui',
                    $quote->currentStatus() === QuoteStatus::Expired => 'Devis expiré sans réponse',
                    default => 'Devis sans réponse depuis '.Wording::days($waiting),
                };
                $at = $lastDay ? today()->setTime(8, 0) : $due;
                $live = $quote->currentStatus() === QuoteStatus::Sent;

                return self::make("devis:{$quote->id}:".$at->toDateString(), 'quote', $title, $who.' · '.($quote->destination ?: $place).', '.Wording::money($quote->total_cents), $at,
                    ['late' => ! $lastDay && $due->lt(today()), 'action' => $live ? 'Relancer' : 'Écrire', 'target' => $target + ($live ? ['quote' => $quote->id] : [])]);
            }
            $untouched = $r->stage === RequestStage::New && $r->source === 'site' && ! ($answered->has($r->contact_id) && $r->created_at->lte($answered[$r->contact_id]));

            return self::make("relance:{$r->id}:".$due->toDateString(), 'follow_up', $untouched ? 'Demande du site sans réponse' : 'Client à relancer', $who.' · '.$place, $due,
                ['late' => $due->lt(today()), 'action' => 'Écrire', 'target' => $target]);
        })->filter()->values();
    }

    private static function tasks(User $user, Carbon $until): Collection
    {
        return Task::query()->where('owner_id', $user->id)->where('status', 'a_faire')->where('due_at', '<=', $until)->with(['taskable', 'giver:id,name'])->get()
            ->map(fn (Task $t) => self::make("tache:{$t->id}:".$t->due_at->toDateString(), 'task', $t->title, in_array($t->origin, ['automatique', PersonalData::REMINDER], true) ? 'Rappel que vous avez demandé' : self::about($t, $user), $t->due_at,
                ['late' => $t->due_at->lt(today()), 'action' => $t->origin === 'automatique' && $t->link() ? 'Écrire' : null, 'target' => $t->taskable && $user->can('view', $t->taskable) ? $t->link() : null]))->toBase();
    }

    /** De qui vient la tâche, et pour quel client. */
    private static function about(Task $t, User $user): string
    {
        return Str::ucfirst(implode(', ', array_filter([
            $t->taskable instanceof Contact && $user->can('view', $t->taskable) ? self::name($t->taskable) : null,
            $t->given_by && $t->giver ? 'demandé par '.$t->giver->name : null,
        ])) ?: 'tâche');
    }

    /** Confiée par quelqu'un d'autre et pas encore due : la personne l'apprend le jour même. */
    private static function given(User $user, Carbon $since): Collection
    {
        return Task::query()->where('owner_id', $user->id)->where('status', Task::TODO)->where('given_at', '>=', $since)
            ->where(fn ($q) => $q->whereNull('due_at')->orWhere('due_at', '>', now()))->with(['taskable', 'giver:id,name'])->get()
            ->map(fn (Task $t) => self::make("confiee:{$t->id}:".$t->given_at->getTimestamp(), 'task', $t->title,
                self::about($t, $user).($t->due_at ? ', pour le '.Wording::date($t->due_at) : ''), $t->given_at, ['target' => $t->taskable && $user->can('view', $t->taskable) ? $t->link() : null]))->toBase();
    }

    /** Rentré depuis une semaine, tout est réglé, et personne n'a encore écrit. */
    private static function thanks($trips): Collection
    {
        $files = $trips->toThank()->whereHas('contact', fn ($c) => $c->whereNull('archived_at'))->with('contact')->get();

        return $files->map(fn (TripFile $f) => self::make("merci:{$f->id}", 'thanks', 'Rentré il y a '.Wording::days((int) $f->return_on->diffInDays(today())),
            self::name($f->contact).' · '.$f->circuit.', à remercier', $f->return_on->copy()->addDays(self::THANK_AFTER_DAYS)->setTime(8, 0),
            ['action' => 'Écrire', 'target' => ['type' => 'trip', 'id' => $f->id]]))->toBase();
    }

    /** Ce qui vient d'arriver, sans être en retard. */
    private static function news(User $user): Collection
    {
        $since = now()->subDays(self::NEWS_DAYS);
        // Une vente enregistrée par quelqu'un d'autre : la personne qui l'a faite le sait déjà.
        $sold = ActivityLog::query()->where('action', 'trip.created')->where('created_at', '>=', $since)
            ->where(fn ($q) => $q->whereNull('user_id')->orWhere('user_id', '!=', $user->id))->pluck('subject_id');
        $out = TripFile::query()->visibleTo($user)->whereKey($sold)->where('status', '!=', 'annule')->with(['contact', 'quote:id,sent_at', 'travelers'])->get()
            ->map(fn (TripFile $f) => self::make("vente:{$f->id}", 'sold', $f->quote_id ? 'Devis accepté, dossier créé' : 'Nouveau dossier de voyage',
                self::name($f->contact).' · '.$f->circuit.($f->todo()['code'] === 'deposit' ? ', paiement attendu' : ''), $f->created_at,
                ['action' => $f->todo()['code'] === 'deposit' ? 'Écrire' : null, 'target' => ['type' => 'trip', 'id' => $f->id]]))->toBase();
        $out = $out->concat(self::given($user, $since));
        if (! $user->isAdmin()) {
            return $out;
        }

        $requests = TravelRequest::query()->live()->where('source', 'site')->where('created_at', '>=', $since)->with('contact')->get()
            // Sans réponse le lendemain, elle devient une relance à faire : pas deux fois la même.
            ->reject(fn (TravelRequest $r) => $r->stage->isActive() && $r->next_follow_up_at?->lte(now()))
            ->map(fn (TravelRequest $r) => self::make("demande:{$r->id}", 'request', 'Nouvelle demande du site',
                self::name($r->contact).' · '.implode(', ', array_filter([$r->destination, $r->travelers_count ? $r->travelers_count.' voyageur'.($r->travelers_count > 1 ? 's' : '') : null])),
                $r->created_at, ['read' => $r->stage !== RequestStage::New, 'target' => ['type' => 'contact', 'id' => $r->contact_id]]));
        // Un apporteur ne voit aucun montant : c'est un administrateur qui lui prépare le rapport (RG26).
        $asked = ActivityLog::query()->where('action', 'report.requested')->where('created_at', '>=', now()->subDays(self::REPORT_DAYS))->get();
        $people = Apporteur::query()->findMany($asked->pluck('subject_id'))->keyBy('id');
        $reports = $asked->map(fn (ActivityLog $l) => ($a = $people->get($l->subject_id)) ? self::make("rapport:{$l->id}", 'report', $a->name.' demande un rapport avec montants',
            '« '.$l->after['message'].' »', $l->created_at, ['target' => ['type' => 'apporteur', 'id' => $a->id]]) : null)->filter();
        $messages = SiteMessage::query()->where('received_at', '>=', $since)->get()
            ->map(fn (SiteMessage $m) => self::make("message:{$m->id}", 'message', 'Nouveau message du site',
                $m->name.' · « '.Str::limit(trim(preg_replace('/\s+/', ' ', $m->subject ?: $m->message)), 60, '…').' »', $m->received_at,
                ['read' => $m->read, 'target' => ['type' => 'messages']]));

        // Une fois par mois au plus : rien ne presse, et la liste attend dans les réglages.
        $old = PersonalData::due()->count();
        $kept = $old ? [self::make('conservation:'.today()->format('Y-m'), 'retention', $old > 1 ? "$old fiches gardées assez longtemps" : 'Une fiche gardée assez longtemps',
            'À garder un an de plus ou à anonymiser', today()->startOfMonth()->setTime(8, 0), ['target' => ['type' => 'retention']])] : [];

        return $out->concat($requests)->concat($messages)->concat($reports)->concat($kept);
    }

    /** Chacun choisit ses emails (RG10). La demande du site arrive déjà dans la boîte commune : en copie sur demande. */
    public const CHOICES = ['request' => false, 'morning' => true, 'late' => true];

    public static function choices(User $user): array
    {
        return array_intersect_key($user->email_choices ?? [], self::CHOICES) + self::CHOICES;
    }

    /** Ce que l'email du matin dit à cette personne : sa journée, ou au moins les soldes en retard depuis ce matin. */
    public static function morning(User $user): Collection
    {
        $choices = self::choices($user);
        if ($choices['morning']) {
            return self::due($user, mine: true, until: today()->endOfDay())->sortBy(fn ($n) => $n['at']->getTimestamp())->values();
        }

        return $choices['late']
            ? self::due($user, mine: true)->filter(fn ($n) => $n['kind'] === 'balance' && $n['at']->isToday())->values()
            : collect();
    }
}
