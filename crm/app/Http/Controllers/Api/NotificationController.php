<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\NewsletterSubscriber;
use App\Models\Task;
use App\Models\TripFile;
use App\Models\User;
use App\Services\Alerts;
use App\Services\Backup\Backups;
use App\Services\Notices;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class NotificationController extends Controller
{
    private const SHOWN = 60;

    public function index(Request $request)
    {
        $all = Notices::for($request->user());

        return [
            'data' => $all->take(self::SHOWN)->map(fn (array $n) => ['at' => $n['at']->toIso8601String()] + $n)->values(),
            'unread' => $all->where('read', false)->count(),
            'choices' => Notices::choices($request->user()),
        ];
    }

    /** Lues : celles de `keys`, ou toutes. */
    public function read(Request $request)
    {
        $data = $request->validate(['keys' => ['nullable', 'array', 'max:100'], 'keys.*' => ['string', 'max:80']]);
        $user = $request->user();
        // Seulement des clés qui existent pour cette personne.
        $keys = Notices::for($user)->where('read', false)->pluck('key');
        self::markRead($user, isset($data['keys']) ? $keys->intersect($data['keys']) : $keys);

        return $this->index($request);
    }

    private static function markRead(User $user, Collection $keys): void
    {
        DB::table('notification_reads')->insertOrIgnore($keys->map(fn ($k) => ['user_id' => $user->id, 'key' => $k, 'read_at' => now()])->values()->all());
    }

    public function choices(Request $request)
    {
        $data = $request->validate(array_map(fn () => ['required', 'boolean'], Notices::CHOICES));
        $request->user()->forceFill(['email_choices' => $data])->save();

        return ['choices' => Notices::choices($request->user())];
    }

    /** Appelé une fois par jour par le site, qui envoie les emails. Une personne sans rien à faire n'y figure pas. */
    public function morning()
    {
        rescue(fn () => TripFile::upkeep());
        rescue(fn () => NewsletterSubscriber::tidy());
        rescue(fn () => Task::tidy());
        rescue(fn () => ActivityLog::tidy());
        rescue(fn () => Alerts::tidy());

        return ['date' => today()->toDateString(), 'backup' => rescue(fn () => Backups::missed()), 'people' => User::query()->where('active', true)->with('apporteur')->get()
            ->map(fn (User $u) => [
                'id' => $u->id, 'name' => $u->name, 'email' => $u->email,
                'items' => Notices::morning($u)->map(fn ($n) => ['title' => $n['title'], 'detail' => $n['detail'], 'late' => $n['late'], 'target' => $n['target']])->values(),
            ])->filter(fn ($p) => $p['items']->isNotEmpty())->values()];
    }
}
