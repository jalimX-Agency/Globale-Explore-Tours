<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Contact;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Services\PersonalData;
use Illuminate\Support\Facades\DB;

/** Un voyage créé par erreur ou pour un essai : il part en entier, depuis la fiche du client ou depuis son dossier. */
class VoyageController extends Controller
{
    public function request(TravelRequest $travelRequest)
    {
        $this->authorize('delete', $travelRequest); // administrateurs seulement (3.3)

        return $this->erase($travelRequest->contact_id, $travelRequest->id, null);
    }

    public function file(TripFile $tripFile)
    {
        $this->authorize('delete', $tripFile);

        return $this->erase($tripFile->contact_id, $tripFile->travel_request_id, $tripFile->id);
    }

    private function erase(int $contact, ?int $request, ?int $file)
    {
        return DB::transaction(function () use ($contact, $request, $file) {
            abort_if(Contact::query()->findOrFail($contact)->anonymized_at !== null, 422, 'Ce client est anonymisé : ses voyages restent pour la comptabilité.');
            $r = $request ? TravelRequest::query()->lockForUpdate()->find($request) : null;
            $files = TripFile::query()->where(fn ($q) => $q->whereKey($file)->when($request, fn ($w) => $w->orWhere('travel_request_id', $request)))->lockForUpdate()->get();
            foreach ($files as $f) {
                // L'argent reçu ou versé appartient aux comptes : il se corrige d'abord, à sa place.
                abort_if($f->commissionLines()->exists(), 409, "Une commission est versée pour le dossier {$f->reference} : annulez d'abord ce versement, sur la fiche de l'apporteur.");
                abort_if($f->paid_cents > 0 || $f->payments()->exists(), 409, "Un paiement est noté dans le dossier {$f->reference} : supprimez d'abord ce paiement, ou annulez le voyage.");
            }
            PersonalData::dropVoyage($r, $files);

            return ['deleted' => true];
        });
    }
}
