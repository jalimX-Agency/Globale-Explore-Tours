<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SavedFilter;
use App\Services\ContactFilter;
use App\Services\Tags;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** « Mes filtres » : chacun les siens, et personne d'autre ne les voit. */
class SavedFilterController extends Controller
{
    public function store(Request $request)
    {
        $data = $this->fields($request);
        $user = $request->user();
        if (SavedFilter::query()->where('user_id', $user->id)->count() >= SavedFilter::MOST) {
            throw ValidationException::withMessages(['name' => 'Vous avez déjà '.SavedFilter::MOST.' filtres. Supprimez-en un d\'abord.']);
        }

        return response()->json(SavedFilter::create($data + ['user_id' => $user->id])->only(['id', 'name', 'query']), 201);
    }

    public function update(Request $request, int $id)
    {
        $f = $this->mine($request, $id);
        $f->update($this->fields($request, $f));

        return $f->only(['id', 'name', 'query']);
    }

    public function destroy(Request $request, int $id)
    {
        $this->mine($request, $id)->delete();

        return response()->noContent();
    }

    private function mine(Request $request, int $id): SavedFilter
    {
        return SavedFilter::query()->where('user_id', $request->user()->id)->findOrFail($id);
    }

    private function fields(Request $request, ?SavedFilter $f = null): array
    {
        $request->merge(['name' => trim((string) $request->input('name'))]);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:40'],
            'query' => [$f ? 'sometimes' : 'required', 'array'],
            'query.filter' => ['nullable', Rule::in([...ContactFilter::TABS, 'tous', 'archives'])],
        ], ['name.required' => 'Donnez un nom à ce filtre.', 'name.max' => 'Quarante caractères au plus.']);
        $same = SavedFilter::query()->where('user_id', $request->user()->id)->where('name_key', Tags::key($data['name']))->when($f, fn ($q) => $q->whereKeyNot($f->id))->exists();
        if ($same) {
            throw ValidationException::withMessages(['name' => 'Vous avez déjà un filtre à ce nom.']);
        }

        return ['name' => $data['name']] + (isset($data['query']) ? ['query' => ['filter' => $data['query']['filter'] ?? 'tous'] + ContactFilter::clean($request->input('query'))] : []);
    }
}
