<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Services\Reports;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

class ReportController extends Controller
{
    /** Demandes de rapport par personne et par jour : au-delà, c'est une erreur ou un double clic. */
    private const ASKS = 5;

    private function report(Request $request): Reports
    {
        $data = $request->validate([
            'from' => ['required', 'date_format:Y-m-d', 'after_or_equal:2000-01-01', 'before_or_equal:today'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            'month' => ['nullable', 'date_format:Y-m'],
        ], ['from.*' => 'La date de début n\'est pas valable.', 'to.after_or_equal' => 'La fin est avant le début.', 'to.*' => 'La date de fin n\'est pas valable.']);

        return new Reports($request->user(), Carbon::parse($data['from']), Carbon::parse($data['to'])->min(today()), $data['month'] ?? null);
    }

    public function show(Request $request)
    {
        $report = $this->report($request);
        ActivityLog::consulted($request->user(), 'rapports');

        return $report->summary();
    }

    public function lines(Request $request)
    {
        $by = $request->user()->isAdmin() ? ['destination', 'source', 'apporteur', 'country', 'partner'] : ['destination', 'source', 'country'];
        $data = $request->validate(['by' => ['required', Rule::in($by)], 'key' => ['required', 'string', 'max:255']]);

        return $this->report($request)->lines($data['by'], $data['key']);
    }

    /** Les lignes des feuilles demandées ; le site en fait un fichier. */
    public function export(Request $request)
    {
        $data = $request->validate(['sheets' => ['required', 'string', 'max:100']]);
        $sheets = array_values(array_unique(explode(',', $data['sheets'])));
        abort_if(array_diff($sheets, Reports::sheetsFor($request->user())) !== [], 403, 'Ce contenu est réservé aux administrateurs.');

        ini_set('memory_limit', '384M'); // des années de ventes dans un seul fichier : rare, et le temps d'une requête
        $report = $this->report($request);
        $out = array_map(fn ($s) => $report->sheet($s), $sheets);
        ActivityLog::record('report.exported', null, null, [
            'from' => $report->from->toDateString(), 'to' => $report->to->toDateString(),
            'rows' => array_combine($sheets, array_map(fn ($s) => count($s['rows']), $out)),
        ]);

        return ['from' => $report->from->toDateString(), 'to' => $report->to->toDateString(), 'sheets' => $out];
    }

    /** RG26 : un apporteur demande à un administrateur un rapport avec des montants. */
    public function ask(Request $request)
    {
        $a = $request->user()->apporteur;
        abort_if($a === null, 403, 'Réservé aux apporteurs.');
        $data = $request->validate(['message' => ['required', 'string', 'max:500']], ['message.required' => 'Écrivez ce dont vous avez besoin.']);
        $today = ActivityLog::query()->where('action', 'report.requested')->where('subject_id', $a->id)->where('created_at', '>=', today())->count();
        abort_if($today >= self::ASKS, 429, 'La direction a déjà reçu vos demandes d\'aujourd\'hui. Écrivez-lui si c\'est urgent.');
        ActivityLog::record('report.requested', $a, null, ['message' => preg_replace('/\s+/', ' ', trim($data['message']))]);

        return response()->noContent();
    }
}
