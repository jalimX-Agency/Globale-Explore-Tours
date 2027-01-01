<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Contact;
use App\Services\Tags;
use Illuminate\Http\Request;

class TagController extends Controller
{
    /** Les noms pour tous ; le nombre de fiches, pour ceux qui voient toutes les fiches. */
    public function index(Request $request)
    {
        $admin = $request->user()->isAdmin();

        return ['data' => collect(Tags::all())->map(fn (int $n, $t) => ['name' => (string) $t] + ($admin ? ['count' => $n] : []))->values()];
    }

    /** Renommer ou retirer partout. */
    public function change(Request $request)
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');
        $data = $request->validate([
            'changes' => ['required', 'array', 'max:200'],
            'changes.*.from' => ['required', 'string', 'max:100'],
            'changes.*.to' => ['nullable', 'string', 'max:'.Tags::LENGTH],
        ]);
        Tags::change(collect($data['changes'])->mapWithKeys(fn ($c) => [$c['from'] => filled($c['to'] ?? null) ? trim(preg_replace('/\s+/u', ' ', $c['to'])) : null])->all());

        return $this->index($request);
    }

    /** Toutes les étiquettes d'une fiche, comme elles doivent rester. */
    public function set(Request $request, Contact $contact)
    {
        $this->authorize('update', $contact);
        $data = $request->validate(self::rules());
        Tags::put($contact, Tags::settle($data['tags']));

        return ['tags' => $contact->tags ?? []];
    }

    public static function rules(): array
    {
        return ['tags' => ['present', 'array', 'max:30'], 'tags.*' => ['nullable', 'string', 'max:'.Tags::LENGTH]];
    }
}
