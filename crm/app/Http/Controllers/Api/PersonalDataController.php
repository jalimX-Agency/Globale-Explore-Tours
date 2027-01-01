<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\Setting;
use App\Services\PersonalData;
use App\Services\QuotePdf;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpKernel\Exception\HttpException;

/** Les droits d'une personne sur ses données : la direction et l'administrateur technique seulement. */
class PersonalDataController extends Controller
{
    private const PER_PAGE = 50;

    public function callAction($method, $parameters)
    {
        abort_unless(request()->user()->isAdmin(), 403, 'Réservé aux administrateurs.');

        return $this->{$method}(...array_values($parameters));
    }

    private static function open(Contact $contact): void
    {
        abort_if($contact->anonymized_at !== null, 422, 'Ces données sont déjà effacées.');
    }

    /** Personne ne reçoit ni n'efface les données d'un autre : quelqu'un a vérifié, et le dit. */
    private static function verified(Request $request): void
    {
        $request->validate(['verified' => ['accepted']], ['verified.*' => 'Vérifiez d\'abord que la demande vient bien de cette personne.']);
    }

    public function show(Contact $contact)
    {
        self::open($contact);

        return PersonalData::situation($contact);
    }

    public function copy(Request $request, Contact $contact)
    {
        self::open($contact);
        self::verified($request);
        $copy = PersonalData::copy($contact);
        $pdf = QuotePdf::print(view('personal-data', $copy + ['name' => $contact->fullName(), 'agency' => config('agency')])->render(), 'Données de '.$contact->fullName());
        ActivityLog::record('contact.exported', $contact);

        return ['pdf' => base64_encode($pdf), 'sheets' => $copy['sheets'], 'documents' => $copy['documents']];
    }

    public function offers(Request $request, Contact $contact)
    {
        self::open($contact);
        PersonalData::offers($contact, $request->validate(['refused' => ['required', 'boolean']])['refused']);

        return response()->noContent();
    }

    public function later(Request $request, Contact $contact)
    {
        self::open($contact);

        return ['remind_on' => PersonalData::later($contact, $request->user())];
    }

    public function notLater(Contact $contact)
    {
        PersonalData::notLater($contact);

        return response()->noContent();
    }

    public function erase(Request $request, Contact $contact)
    {
        self::verified($request);

        return ['result' => PersonalData::erase($contact, 'demande')];
    }

    // ---- Les fiches gardées assez longtemps ---------------------------------------------------------------------

    public function index()
    {
        $page = PersonalData::due()->oldest('id')->paginate(self::PER_PAGE);

        return [
            'data' => PersonalData::reasons($page->getCollection()),
            'meta' => ['page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
            'handled' => PersonalData::handled(),
            'durations' => PersonalData::durations(),
            'choices' => PersonalData::CHOICES,
            'reasons' => PersonalData::KEEP,
        ];
    }

    /** @return int[] */
    private static function chosen(Request $request): array
    {
        return $request->validate(['ids' => ['required', 'array', 'min:1', 'max:'.self::PER_PAGE], 'ids.*' => ['integer']])['ids'];
    }

    public function keep(Request $request)
    {
        $why = $request->validate(['why' => ['required', Rule::in(PersonalData::KEEP)]], ['why.*' => 'Choisissez une raison.'])['why'];

        return ['done' => PersonalData::keep(self::chosen($request), $why)];
    }

    /** Seulement des fiches encore dans la liste : quelqu'un a pu leur écrire depuis l'ouverture de la page. */
    public function anonymize(Request $request)
    {
        $ids = self::chosen($request);
        $done = 0;
        foreach (PersonalData::due()->whereKey($ids)->get() as $contact) {
            try {
                PersonalData::erase($contact, 'delai');
                $done++;
            } catch (HttpException) {
                // un voyage ou un paiement est arrivé entre-temps : la fiche reste
            }
        }

        return ['done' => $done, 'left' => count($ids) - $done];
    }

    public function durations(Request $request)
    {
        $data = $request->validate(array_map(fn ($years) => ['required', 'integer', Rule::in($years)], PersonalData::CHOICES));
        $before = PersonalData::durations();
        foreach ($data as $kind => $years) {
            Setting::updateOrCreate(['key' => "retention_$kind"], ['value' => (string) $years]);
        }
        if ($before != $data) {
            ActivityLog::record('retention.updated', null, $before, $data);
        }

        return ['durations' => PersonalData::durations(), 'due' => PersonalData::due()->count()];
    }
}
