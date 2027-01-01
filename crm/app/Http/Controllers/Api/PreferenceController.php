<?php

namespace App\Http\Controllers\Api;

use App\Enums\TripFileStatus;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\Traveler;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Ce que la personne aime, pour lui proposer le bon voyage (6.1). */
class PreferenceController extends Controller
{
    public function __invoke(Request $request, Contact $contact)
    {
        $this->authorize('update', $contact);
        $data = $request->validate([
            'types' => ['nullable', 'array'],
            'types.*' => [Rule::in(Contact::TRIP_TYPES)],
            'destinations' => ['nullable', 'string', 'max:255'],
            'seasons' => ['nullable', 'array'],
            'seasons.*' => [Rule::in(Contact::SEASONS)],
            'budget_cents' => ['nullable', 'integer', 'min:1', 'max:1000000000'],
            'travelers_count' => ['nullable', 'integer', 'min:1', 'max:200'],
            'needs' => ['nullable', 'string', 'max:1000'],
        ]);
        $new = array_filter($data, fn ($v) => filled($v)) ?: null;
        $before = $contact->preferences;

        if ($new != $before) {
            DB::transaction(function () use ($contact, $new, $before, $request) {
                $contact->forceFill(['preferences' => $new, 'updated_by' => $request->user()->id])->save();
                // Les voyages à venir suivent, sauf si l'équipe y a écrit autre chose.
                $had = $before['needs'] ?? null;
                $open = $contact->tripFiles()->visibleTo($request->user())->whereNotIn('status', [TripFileStatus::Finished, TripFileStatus::Cancelled])->select('id');
                if ($had !== ($new['needs'] ?? null)) {
                    Traveler::query()->whereIn('trip_file_id', $open)->where('is_main', true)->where('contact_id', $contact->id)->get()
                        ->filter(fn (Traveler $t) => blank($t->special_needs) || $t->special_needs === $had)
                        ->each(fn (Traveler $t) => $t->update(['special_needs' => $new['needs'] ?? null]));
                }
                // Le journal dit que c'est fait, jamais quoi : un besoin peut parler de santé.
                ActivityLog::record('contact.preferences', $contact);
            });
        }

        return ['preferences' => $contact->preferences];
    }
}
