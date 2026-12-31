<?php

namespace App\Http\Controllers\Api;

use App\Enums\RequestStage;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\SiteMessage;
use App\Models\Task;
use App\Models\TravelRequest;
use App\Models\TripFile;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    /** Ce que le site a envoyé et que personne n'a encore traité : les pastilles du menu et l'accueil. */
    public function inbox(Request $request)
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');

        return [
            'requests' => TravelRequest::query()->live()->where('source', 'site')->where('stage', RequestStage::New->value)->count(),
            'messages' => SiteMessage::where('read', false)->count(),
        ];
    }

    public function __invoke(Request $request)
    {
        $user = $request->user();
        $active = TravelRequest::query()->visibleTo($user)->live()->whereNotIn('stage', [RequestStage::Won->value, RequestStage::Lost->value]);

        // One grouped query answers three tiles: per-stage counts, active prospects and the RG8
        // "no follow-up planned" alert (it used to be three separate round trips).
        $stages = TravelRequest::query()->visibleTo($user)->live()
            ->selectRaw('stage, count(*) as n, sum(case when next_follow_up_at is null then 1 else 0 end) as no_follow_up')
            ->groupBy('stage')->toBase()->get()->keyBy('stage'); // toBase: raw strings, not the enum cast
        $byStage = $stages->map(fn ($r) => (int) $r->n);
        $closed = [RequestStage::Won->value, RequestStage::Lost->value];
        $activeCount = $stages->except($closed)->sum(fn ($r) => (int) $r->n);
        $missingFollowUp = $stages->except($closed)->sum(fn ($r) => (int) $r->no_follow_up);

        // Tout ce qui est dû, puis la semaine qui vient : la page d'accueil est la liste de travail du jour.
        $upcoming = (clone $active)->with('contact:id,first_name,last_name,email,phone,whatsapp')
            ->where('next_follow_up_at', '<=', now()->addDays(7)->endOfDay())
            ->orderBy('next_follow_up_at')->limit(100)->get()->map(fn ($r) => [
                'id' => $r->id,
                'contact_id' => $r->contact_id,
                'contact_name' => trim(($r->contact->first_name ?? '').' '.$r->contact->last_name),
                'phone' => $r->contact->phone,
                'whatsapp' => $r->contact->whatsapp,
                'email' => $r->contact->email,
                'destination' => $r->destination,
                'stage_label' => $r->stage->label(),
                'next_follow_up_at' => $r->next_follow_up_at->toIso8601String(),
                'overdue' => $r->next_follow_up_at->isPast(),
            ]);

        $out = [
            'active_prospects' => $activeCount,
            'clients' => Contact::query()->visibleTo($user)->whereNull('archived_at')->clients()->count(),
            'contacts' => Contact::query()->visibleTo($user)->whereNull('archived_at')->count(),
            'tasks_todo' => Task::where('owner_id', $user->id)->where('status', 'a_faire')->count(),
            'missing_follow_up' => $missingFollowUp, // RG8 : alerte
            // Des personnes, pas des demandes : le même nombre que l'onglet « À relancer ».
            'follow_ups_due' => (clone $active)->where('next_follow_up_at', '<=', now()->endOfDay())->distinct()->count('contact_id'),
            'by_stage' => collect(RequestStage::cases())->map(fn ($s) => ['value' => $s->value, 'label' => $s->label(), 'count' => (int) ($byStage[$s->value] ?? 0)])->values(),
            'upcoming_follow_ups' => $upcoming,
            'departures' => DepartureController::next($user),
        ];

        // Chiffres financiers : le champ n'existe pas pour un apporteur (3.2), il n'est pas masqué.
        if ($user->isAdmin()) {
            ActivityLog::consulted($user, 'accueil');
            $out['revenue_cents'] = (int) TripFile::query()->sold()->sum('total_cents');
        } elseif ($user->apporteur) {
            $out['my_commission_cents'] = (int) TripFile::query()->visibleTo($user)->sold()->get()->sum(fn ($f) => $f->commissionCents());
        }

        return $out;
    }
}
