<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Les visites guidées des pages : chacun a les siennes, et les retrouve sur tous ses appareils. */
class TourController extends Controller
{
    /** Bien plus que le CRM n'a de pages : une limite, pas un réglage. */
    private const MAX_PAGES = 100;

    public function show(Request $request)
    {
        return $this->state($request->user());
    }

    /** `page` et `version` : cette visite est vue. `auto` : les visites s'ouvrent seules, ou non. `reset` : tout recommence. */
    public function update(Request $request)
    {
        $data = $request->validate([
            'page' => ['required_without_all:auto,reset', 'string', 'max:40', 'regex:/^[a-z-]+$/'],
            'version' => ['required_with:page', 'integer', 'between:1,1000'],
            'auto' => ['sometimes', 'boolean'],
            'reset' => ['sometimes', 'accepted'],
        ]);

        // Deux pages ouvertes en même temps : la deuxième ne doit pas effacer la première.
        $user = DB::transaction(function () use ($request, $data) {
            $user = User::query()->lockForUpdate()->findOrFail($request->user()->id);
            $tours = isset($data['reset']) ? [] : $user->tours ?? [];
            if (isset($data['auto'])) {
                $tours['auto'] = (bool) $data['auto'];
            }
            if ($page = $data['page'] ?? null) {
                $seen = $tours['seen'] ?? [];
                abort_if(! isset($seen[$page]) && count($seen) >= self::MAX_PAGES, 422, 'Trop de visites enregistrées.');
                $tours['seen'] = [$page => max($seen[$page] ?? 0, $data['version'])] + $seen;
            }
            $user->forceFill(['tours' => $tours])->save();

            return $user;
        });

        return $this->state($user);
    }

    private function state(User $user): array
    {
        return ['name' => $user->name, 'auto' => $user->tours['auto'] ?? true, 'seen' => (object) ($user->tours['seen'] ?? [])];
    }
}
