<?php

namespace App\Http\Controllers\Api;

use App\Enums\RequestStage;
use App\Http\Controllers\Controller;
use App\Models\Contact;
use App\Models\Task;
use App\Models\TravelRequest;
use App\Models\TripFile;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    public function __invoke(Request $request)
    {
        $user = $request->user();
        $active = TravelRequest::query()->visibleTo($user)->whereNotIn('stage', [RequestStage::Won->value, RequestStage::Lost->value]);

        $byStage = TravelRequest::query()->visibleTo($user)->selectRaw('stage, count(*) as n')->groupBy('stage')->pluck('n', 'stage');

        $upcoming = (clone $active)->with('contact:id,first_name,last_name')->whereNotNull('next_follow_up_at')
            ->orderBy('next_follow_up_at')->limit(8)->get()->map(fn ($r) => [
                'id' => $r->id,
                'contact_id' => $r->contact_id,
                'contact_name' => trim(($r->contact->first_name ?? '').' '.$r->contact->last_name),
                'stage_label' => $r->stage->label(),
                'next_follow_up_at' => $r->next_follow_up_at->toIso8601String(),
                'overdue' => $r->next_follow_up_at->isPast(),
            ]);

        $out = [
            'active_prospects' => (clone $active)->count(),
            'clients' => TripFile::query()->visibleTo($user)->whereIn('status', ['confirme', 'solde', 'termine'])->distinct('contact_id')->count('contact_id'),
            'contacts' => Contact::query()->visibleTo($user)->whereNull('archived_at')->count(),
            'tasks_todo' => Task::where('owner_id', $user->id)->where('status', 'a_faire')->count(),
            'missing_follow_up' => TravelRequest::query()->visibleTo($user)->missingFollowUp()->count(), // RG8 : alerte
            'by_stage' => collect(RequestStage::cases())->map(fn ($s) => ['value' => $s->value, 'label' => $s->label(), 'count' => (int) ($byStage[$s->value] ?? 0)])->values(),
            'upcoming_follow_ups' => $upcoming,
        ];

        // Chiffres financiers : le champ n'existe pas pour un apporteur (3.2), il n'est pas masqué.
        if ($user->isAdmin()) {
            $out['revenue_cents'] = (int) TripFile::query()->whereIn('status', ['confirme', 'solde', 'termine'])->sum('total_cents');
        } elseif ($user->apporteur) {
            $out['my_commission_cents'] = (int) TripFile::query()->visibleTo($user)->with('apporteur')
                ->whereIn('status', ['confirme', 'solde', 'termine'])->get()->sum(fn ($f) => $f->commissionCents());
        }

        return $out;
    }
}
