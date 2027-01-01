<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Import;
use App\Services\Importer;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;

/** Reprendre un fichier Excel ou CSV. Réservé aux administrateurs : tout le monde verrait sinon les ventes de l'agence. */
class ImportController extends Controller
{
    private function adminsOnly(Request $request): void
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');
    }

    private static function shape(Import $i): array
    {
        return $i->only(['id', 'file_name', 'counts']) + ['at' => $i->created_at->toIso8601String(), 'by' => $i->author?->name, 'cancelled' => $i->cancelled_at !== null];
    }

    /** L'historique, et le sens donné aux colonnes : un fichier aux mêmes titres les reprend. */
    public function index(Request $request)
    {
        $this->adminsOnly($request);

        return ['data' => Import::query()->with('author:id,name')->latest('id')->limit(30)->get()->map(fn (Import $i) => self::shape($i) + $i->only(['columns', 'answers']))];
    }

    public function check(Request $request)
    {
        $this->adminsOnly($request);

        return ['rows' => (new Importer)->check($this->rows($request))];
    }

    public function store(Request $request)
    {
        $this->adminsOnly($request);
        self::takeRoom();
        $rows = $this->rows($request);
        $data = $request->validate([
            'uid' => ['required', 'uuid'], 'file_name' => ['required', 'string', 'max:255'], 'left' => ['required', 'integer', 'min:0', 'max:'.Importer::MAX_ROWS],
            'columns' => ['required', 'array', 'max:200'], 'columns.*' => ['array:title,field'], 'answers' => ['nullable', 'array:date,paid'],
        ]);
        // La réponse s'est perdue et le site redemande : le même envoi rend le même import.
        if ($done = Import::query()->firstWhere('uid', $data['uid'])) {
            return self::shape($done);
        }
        try {
            $import = retry(3, fn () => (new Importer)->run($data + ['answers' => null, 'rows' => $rows], $request->user()), 50, fn ($e) => $e instanceof UniqueConstraintViolationException && ! Import::query()->where('uid', $data['uid'])->exists());
        } catch (UniqueConstraintViolationException) {
            return self::shape(Import::query()->where('uid', $data['uid'])->firstOrFail());
        } catch (\DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json(self::shape($import), 201);
    }

    /** Ce qu'une annulation retirerait, pour le dire avant. */
    public function undoing(Request $request, Import $import)
    {
        $this->adminsOnly($request);
        $gone = Importer::undoing($import);

        return ['trips' => $gone['trips']->count(), 'contacts' => $gone['contacts']->count(), 'kept' => $gone['kept']];
    }

    public function undo(Request $request, Import $import)
    {
        $this->adminsOnly($request);
        self::takeRoom();
        try {
            return Importer::undo($import);
        } catch (\DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
    }

    /** 5 000 lignes aux longues notes demandent plus que les 128 Mo et les 30 secondes habituels. */
    private static function takeRoom(): void
    {
        ini_set('memory_limit', '384M');
        set_time_limit(280);
    }

    /** Lues à la main : vérifier `rows.*.champ` avec les règles de Laravel prend des minutes sur des milliers de lignes. */
    private function rows(Request $request): array
    {
        $rows = $request->input('rows');
        abort_unless(is_array($rows) && array_is_list($rows) && $rows && array_all($rows, fn ($r) => is_array($r)), 422, 'Aucune ligne à importer.');
        abort_if(count($rows) > Importer::MAX_ROWS, 422, 'Un fichier compte 5 000 lignes au plus. Coupez-le en deux.');

        return $rows;
    }
}
