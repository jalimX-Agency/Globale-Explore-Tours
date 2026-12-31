<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\User;
use App\Services\Journal;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Consultable par les administrateurs, non modifiable (6.11) : ici on lit et on exporte, rien d'autre. */
class JournalController extends Controller
{
    private const PER_PAGE = 60;

    /** Au-delà, un fichier ne se lit plus : la personne choisit une période plus courte. */
    private const MOST = 5000;

    private function filters(Request $request): array
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');

        return $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'person' => ['nullable', 'regex:/^(site|auto|\d{1,9})$/'],
            'kind' => ['nullable', Rule::in(Journal::KINDS)],
            'days' => ['nullable', 'integer', 'min:1', 'max:366'],
        ]);
    }

    public function index(Request $request)
    {
        $page = Journal::query($this->filters($request))->latest('id')->paginate(self::PER_PAGE);

        return [
            'data' => (new Journal($page->getCollection()))->lines(),
            'meta' => [
                'page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(),
                'people' => User::query()->orderByDesc('active')->orderBy('name')->get(['id', 'name'])->map(fn (User $u) => $u->only(['id', 'name'])),
            ],
        ];
    }

    /** Les lignes cochées, ou toutes celles que les filtres montrent. */
    public function export(Request $request)
    {
        $f = $this->filters($request);
        $ids = $request->validate(['ids' => ['nullable', 'array', 'max:'.self::MOST], 'ids.*' => ['integer']])['ids'] ?? null;
        $query = $ids ? Journal::query(['days' => 366])->whereKey($ids) : Journal::query($f);
        abort_if($query->count() > self::MOST, 422, 'Plus de '.self::MOST.' lignes : choisissez une période plus courte ou une seule personne.');

        $sheet = (new Journal($query->latest('id')->get()))->sheet();
        ActivityLog::record('journal.exported', null, null, ['count' => count($sheet['rows'])]);

        return ['date' => today()->toDateString(), 'sheet' => $sheet];
    }
}
