<?php

namespace App\Http\Controllers\Api;

use App\Enums\TripFileStatus;
use App\Http\Controllers\Controller;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/** Les départs à venir : une autre vue des dossiers, rien ne s'y saisit. Un apporteur n'y voit que les siens. */
class DepartureController extends Controller
{
    public function index(Request $request)
    {
        $this->authorize('viewAny', TripFile::class);
        TripFile::upkeep();
        $user = $request->user();

        return [
            'data' => self::running($user)->where(fn ($q) => $q->whereNull('return_on')->orWhereDate('return_on', '>=', today()))
                ->get()->reject(fn (TripFile $f) => $f->isPast())->map(fn (TripFile $f) => self::row($f))->values(),
            'people' => $user->isAdmin() ? User::query()->where('active', true)->orderBy('name')->get(['id', 'name']) : [],
        ];
    }

    /** Les trois prochains, pour la vue d'ensemble. */
    public static function next(User $user, int $n = 3)
    {
        return self::running($user)->whereDate('departure_on', '>=', today())->limit($n)->get()->map(fn (TripFile $f) => self::row($f))->values();
    }

    private static function running(User $user): Builder
    {
        return TripFile::query()->visibleTo($user)->whereIn('status', [TripFileStatus::Pending, TripFileStatus::Confirmed, TripFileStatus::Paid])
            ->with(['contact', 'owner', 'travelers', 'quote:id,sent_at', 'documents:id,trip_file_id,type,sent_at', 'partners'])
            ->orderBy('departure_on')->orderBy('id');
    }

    private static function row(TripFile $f): array
    {
        return [
            'id' => $f->id,
            'reference' => $f->reference,
            'client' => $f->contact->fullName(),
            'phone' => $f->contact->phone ?? $f->contact->whatsapp,
            'destination' => $f->circuit,
            'departure_on' => $f->departure_on?->toDateString(),
            'return_on' => $f->return_on?->toDateString(),
            'group' => self::group($f),
            'travelers' => $f->travelers->count(),
            'agencies' => $f->partners->where('pivot.role', 'organise')->pluck('name')->values(),
            'owner' => $f->owner?->only(['id', 'name']),
            'missing' => $f->missing(),
        ];
    }

    private static function group(TripFile $f): string
    {
        $days = $f->departure_on ? (int) today()->diffInDays($f->departure_on, false) : null;

        return match (true) {
            $days === null => 'undated',
            $days < 0 => 'away',
            $days < 7 => 'week',
            $days <= 30 => 'month',
            default => 'later',
        };
    }
}
