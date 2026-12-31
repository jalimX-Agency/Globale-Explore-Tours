<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Contact;
use App\Models\Partner;
use App\Models\Quote;
use App\Models\Traveler;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/** Recherche globale (6.10) : nom, email, téléphone, référence. Un apporteur ne trouve que ses clients. */
class SearchController extends Controller
{
    private const SHOWN = 5;

    /** Les fiches ouvertes récemment, telles que le navigateur les retient : « c12 », « d3 ». */
    private const LETTERS = ['c' => 'contacts', 'd' => 'trips', 'q' => 'quotes', 'a' => 'partners'];

    public function __invoke(Request $request)
    {
        $user = $request->user();
        $q = $request->validate(['q' => ['nullable', 'string', 'max:100'], 'seen' => ['nullable', 'string', 'max:200']]);
        $term = trim($q['q'] ?? '');
        if ($term === '') {
            return ['seen' => $this->seen($user, explode(',', $q['seen'] ?? ''))];
        }

        $phone = Contact::looksLikePhone($term);
        // « 0003 » est la fin d'une référence, pas un morceau de téléphone.
        $digits = preg_match('/^[\d\s+().\/-]+$/', $term) === 1;
        $words = preg_split('/\s+/', Contact::searchable($term), -1, PREG_SPLIT_NO_EMPTY);
        $like = fn (string $w) => '%'.addcslashes($w, '%_\\').'%';

        $contacts = $digits && ! $phone ? null : self::contacts($user)->search($term)->orderByRaw('case when archived_at is null then 0 else 1 end')->latest('updated_at')->latest('id');
        $trips = self::trips($user)->search($term)->latest('id');
        $quotes = self::quotes($user)->where(function ($w) use ($words, $like, $phone, $term) {
            $w->where(function ($all) use ($words, $like) {
                foreach ($words as $word) {
                    $all->where(fn ($x) => $x->whereRaw("lower(quotes.reference) like ? escape '\\'", [$like($word)])
                        ->orWhereRaw("lower(quotes.destination) like ? escape '\\'", [$like($word)])
                        ->orWhereHas('travelRequest.contact', fn ($c) => $c->whereRaw("contacts.search_text like ? escape '\\'", [$like($word)])));
                }
            });
            if ($phone) {
                $w->orWhereHas('travelRequest.contact', fn ($c) => $c->search($term));
            }
        })->latest('id');
        $partners = $user->isAdmin()
            ? Partner::query()->with('contacts')->orderBy('name')->get()->filter(function (Partner $p) use ($words) {
                $text = Contact::searchable($p->name, $p->country, ...$p->contacts->map(fn ($c) => $c->name.' '.$c->email)->all());

                return collect($words)->every(fn ($w) => str_contains($text, $w));
            })->sortBy(fn (Partner $p) => $p->archived_at !== null)
            : collect();

        return [
            // `listed` : ceux que la liste des clients montrera, sans les archivés.
            'contacts' => $contacts ? $this->some($contacts, fn (Contact $c) => self::contact($c)) + ['listed' => (clone $contacts)->whereNull('archived_at')->count()] : ['total' => 0, 'rows' => [], 'listed' => 0],
            'trips' => $this->some($trips, fn (TripFile $f) => self::trip($f, $words)),
            'quotes' => $this->some($quotes, fn (Quote $x) => self::quote($x)),
            'partners' => ['total' => $partners->count(), 'rows' => $partners->take(self::SHOWN)->map(fn (Partner $p) => self::partner($p))->values()],
        ];
    }

    private function some(Builder $query, callable $row): array
    {
        $found = (clone $query)->limit(self::SHOWN + 1)->get();

        return ['total' => $found->count() > self::SHOWN ? $query->count() : $found->count(), 'rows' => $found->take(self::SHOWN)->map($row)->values()];
    }

    /** Le navigateur ne garde que des numéros : les noms viennent d'ici, avec les droits d'aujourd'hui. */
    private function seen(User $user, array $keys): array
    {
        $keys = array_slice(array_values(array_filter($keys, fn ($k) => preg_match('/^[cdqa]\d{1,9}$/', $k))), 0, 8);
        $ids = fn (string $letter) => array_map(fn ($k) => (int) substr($k, 1), array_filter($keys, fn ($k) => $k[0] === $letter));
        $found = [];
        foreach (self::LETTERS as $letter => $group) {
            if (! ($wanted = $ids($letter)) || ($letter === 'a' && ! $user->isAdmin())) {
                continue;
            }
            $rows = match ($letter) {
                'c' => self::contacts($user)->whereKey($wanted)->get()->map(fn ($c) => self::contact($c)),
                'd' => self::trips($user)->whereKey($wanted)->get()->map(fn ($f) => self::trip($f)),
                'q' => self::quotes($user)->whereKey($wanted)->get()->map(fn ($x) => self::quote($x)),
                'a' => Partner::query()->whereKey($wanted)->get()->map(fn ($p) => self::partner($p)),
            };
            foreach ($rows as $r) {
                $found[$letter.$r['id']] = ['group' => $group] + $r;
            }
        }

        return array_values(array_filter(array_map(fn ($k) => $found[$k] ?? null, $keys)));
    }

    // ---- Ce que chacun peut trouver, et ce qui s'en affiche -----------------------------------------------------

    private static function contacts(User $user): Builder
    {
        return Contact::query()->visibleTo($user)->when(! $user->isAdmin(), fn ($q) => $q->whereNull('archived_at'))->with('latestRequest');
    }

    private static function trips(User $user): Builder
    {
        return TripFile::query()->visibleTo($user)->with('contact');
    }

    private static function quotes(User $user): Builder
    {
        return Quote::query()->latestVersion()->whereHas('travelRequest', fn ($r) => $r->visibleTo($user))->with('travelRequest.contact');
    }

    private static function name(?Contact $c): string
    {
        return trim(($c?->first_name ?? '').' '.($c?->last_name ?? ''));
    }

    private static function contact(Contact $c): array
    {
        $r = $c->latestRequest;

        return ['id' => $c->id, 'title' => self::name($c), 'detail' => implode(', ', array_filter([$c->phone, $c->email])),
            'side' => $c->archived_at ? 'Archivé' : ($r ? $r->stage->label() : null), 'archived' => $c->archived_at !== null, 'traveler' => null];
    }

    private static function trip(TripFile $f, array $words = []): array
    {
        $client = Contact::searchable(self::name($f->contact), $f->reference, $f->circuit, $f->contact?->email);
        // Trouvé par quelqu'un qui part avec le client : le dire, sinon le résultat semble sans rapport.
        $hidden = array_filter($words, fn ($w) => ! str_contains($client, $w));
        $traveler = $hidden ? $f->travelers->first(fn (Traveler $t) => collect($hidden)->every(fn ($w) => str_contains(Contact::searchable($t->name()), $w))) : null;

        return ['id' => $f->id, 'title' => $f->reference, 'detail' => implode(', ', array_filter([self::name($f->contact), $f->circuit])),
            'side' => $f->status->value === 'annule' || ! $f->departure_on || $f->departure_on->lt(today()) ? $f->status->label() : 'Départ le '.$f->departure_on->format('d/m/y'),
            'archived' => false, 'traveler' => $traveler?->name()];
    }

    private static function quote(Quote $q): array
    {
        return ['id' => $q->id, 'title' => $q->reference, 'detail' => implode(', ', array_filter([self::name($q->travelRequest->contact), $q->destination])),
            'side' => $q->currentStatus()->label(), 'archived' => false, 'traveler' => null];
    }

    private static function partner(Partner $p): array
    {
        return ['id' => $p->id, 'title' => $p->name, 'detail' => $p->country ?? '', 'side' => $p->archived_at ? 'Archivée' : null, 'archived' => $p->archived_at !== null, 'traveler' => null];
    }
}
