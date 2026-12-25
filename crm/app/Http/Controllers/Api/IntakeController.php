<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Contact;
use App\Models\Exchange;
use App\Models\TravelRequest;
use App\Models\User;
use App\Services\EmailTemplates;
use App\Services\Notices;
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
            'tour_label' => ['nullable', 'string', 'max:1000'],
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

        $created = $intake->request($data);

        // Le site envoie l'accusé de réception et prévient l'équipe : le CRM donne le texte et les destinataires.
        return response()->json(['created' => $created] + ($created ? [
            'acknowledgment' => rescue(fn () => EmailTemplates::filled(['accuse' => fn () => [
                'prénom' => ($data['first_name'] ?? null) ?: $data['last_name'],
                'voyage' => ($data['tour_label'] ?? null) ?: ($data['tour_name'] ?? null) ?: ($data['destinations'] ?? null),
            ]])['accuse'][$data['language'] ?? 'fr']),
            'notify' => User::query()->where('active', true)->get()->filter(fn (User $u) => $u->isAdmin() && Notices::choices($u)['request'])->pluck('email')->values(),
        ] : []), $created ? 201 : 200);
    }

    /** L'accusé de réception est vraiment parti : il rejoint l'historique du client (6.8). */
    public function acknowledged(Request $request)
    {
        $data = $request->validate(['uid' => ['required', 'string', 'max:100'], 'subject' => ['required', 'string', 'max:255'], 'message' => ['required', 'string', 'max:6000']]);
        $sent = TravelRequest::query()->where('external_uid', $data['uid'])->firstOrFail();
        Exchange::firstOrCreate(['uid' => 'a:'.substr(hash('sha256', $data['uid']), 0, 50)], [
            'channel' => 'email', 'template' => 'accuse', 'subject' => 'Email envoyé : '.Exchange::templateName('accuse'),
            'body' => "Objet : {$data['subject']}\n\n{$data['message']}", 'occurred_at' => now(),
            'exchangeable_type' => (new Contact)->getMorphClass(), 'exchangeable_id' => $sent->contact_id, 'travel_request_id' => $sent->id,
        ]);

        return response()->json(['ok' => true]);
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
