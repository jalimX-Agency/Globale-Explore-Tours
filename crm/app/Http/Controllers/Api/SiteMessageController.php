<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\SiteMessage;
use App\Services\SiteIntake;
use Illuminate\Http\Request;

/** Réservé à la direction et à l'admin technique : les apporteurs ne voient pas les messages. */
class SiteMessageController extends Controller
{
    private function adminsOnly(Request $request): void
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');
    }

    private static function payload(SiteMessage $m): array
    {
        return [
            'id' => $m->id,
            'name' => $m->name,
            'email' => $m->email,
            'phone' => $m->phone,
            'subject' => $m->subject,
            'message' => $m->message,
            'read' => $m->read,
            'contact_id' => $m->contact_id,
            'received_at' => $m->received_at->toIso8601String(),
        ];
    }

    public function index(Request $request)
    {
        $this->adminsOnly($request);

        return [
            'data' => SiteMessage::query()->latest('received_at')->latest('id')->limit(200)->get()->map(self::payload(...)),
            'meta' => ['total' => SiteMessage::count(), 'unread' => SiteMessage::where('read', false)->count()],
        ];
    }

    public function update(Request $request, SiteMessage $message)
    {
        $this->adminsOnly($request);
        $message->update($request->validate(['read' => ['required', 'boolean']]));

        return self::payload($message);
    }

    public function destroy(Request $request, SiteMessage $message)
    {
        $this->adminsOnly($request);
        $message->delete();
        ActivityLog::record('message.deleted', $message);

        return response()->noContent();
    }

    public function convert(Request $request, SiteMessage $message, SiteIntake $intake)
    {
        $this->adminsOnly($request);

        return self::payload($intake->convert($message));
    }
}
