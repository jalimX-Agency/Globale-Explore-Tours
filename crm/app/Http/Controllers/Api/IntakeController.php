<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\SiteIntake;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Le site a déjà validé le formulaire : les règles restent larges, pour ne jamais refuser une
 * demande réelle (les longueurs sont coupées à l'enregistrement).
 */
class IntakeController extends Controller
{
    private const COMMON = [
        'uid' => ['required', 'string', 'max:100'],
        'email' => ['required', 'string', 'max:1000'],
        'phone' => ['nullable', 'string', 'max:1000'],
        'language' => ['nullable', 'in:fr,en,es'],
        'received_at' => ['nullable', 'date'],
    ];

    public function request(Request $request, SiteIntake $intake)
    {
        $data = $request->validate(self::COMMON + [
            'first_name' => ['nullable', 'string', 'max:1000'],
            'last_name' => ['required', 'string', 'max:1000'],
            'tour_name' => ['nullable', 'string', 'max:1000'],
            'destinations' => ['nullable', 'string', 'max:2000'],
            'preferred_date' => ['nullable', 'date'],
            'adults' => ['required', 'integer', 'min:1'],
            'children' => ['nullable', 'integer', 'min:0'],
            'duration' => ['nullable', 'string', 'max:1000'],
            'budget' => ['nullable', 'string', 'max:1000'],
            'heard_about' => ['nullable', 'string', 'max:1000'],
            'message' => ['nullable', 'string', 'max:20000'],
            'status' => ['nullable', Rule::in(['pending', 'contacted', 'confirmed', 'cancelled'])],
        ]);

        return response()->json(['created' => $created = $intake->request($data)], $created ? 201 : 200);
    }

    /** Parmi ces envois, ceux que le CRM n'a jamais reçus : sert à l'import de l'historique. */
    public function missing(Request $request)
    {
        $uids = $request->validate(['uids' => ['present', 'array', 'max:5000'], 'uids.*' => ['string', 'max:100']])['uids'];
        $known = DB::table('intake_receipts')->whereIn('uid', $uids)->pluck('uid')->all();

        return ['missing' => array_values(array_diff($uids, $known))];
    }

    public function message(Request $request, SiteIntake $intake)
    {
        $data = $request->validate(self::COMMON + [
            'name' => ['required', 'string', 'max:1000'],
            'subject' => ['nullable', 'string', 'max:2000'],
            'message' => ['required', 'string', 'max:20000'],
            'read' => ['nullable', 'boolean'],
        ]);

        return response()->json(['created' => $created = $intake->message($data)], $created ? 201 : 200);
    }
}
