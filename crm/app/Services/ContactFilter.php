<?php

namespace App\Services;

use App\Enums\ContactSource;
use App\Models\Contact;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

/** Les onglets et les filtres de la liste des clients : la même règle pour la liste, ses nombres et les filtres enregistrés. */
final class ContactFilter
{
    public const TABS = ['prospects', 'clients', 'sans_relance', 'a_relancer'];

    public const KEYS = ['destination', 'tag', 'country', 'source'];

    private const CLOSED = ['gagne', 'perdu'];

    /** @var array{requests: array, trips: array, wishes: array}|null texte écrit ou numéro de fiche => pays */
    private ?array $places = null;

    private ?array $countries = null;

    public function __construct(private readonly User $user) {}

    /** Ce qui vient d'une adresse ou d'un filtre enregistré, sans le reste. */
    public static function clean(array $query): array
    {
        return array_filter(array_map(fn ($v) => is_scalar($v) ? trim(mb_substr((string) $v, 0, 100)) : '', array_intersect_key($query, array_flip(self::KEYS))), fn ($v) => $v !== '');
    }

    /** Un onglet de la liste ; `$b` contient encore les fiches archivées. */
    public function tab(Builder $b, string $tab): Builder
    {
        if ($tab === 'archives' && $this->user->isAdmin()) {
            return $b->whereNotNull('archived_at')->whereNull('anonymized_at');
        }
        $b->whereNull('archived_at');

        return match ($tab) {
            'prospects' => $b->whereHas('travelRequests', fn ($r) => $r->whereNotIn('stage', self::CLOSED))->whereNotIn('id', Contact::query()->clients()->select('id')),
            'clients' => $b->clients(),
            // RG8 : un prospect actif sans prochaine relance.
            'sans_relance' => $b->whereHas('travelRequests', fn ($r) => $r->missingFollowUp()),
            // À appeler : une relance due aujourd'hui ou en retard.
            'a_relancer' => $b->whereHas('travelRequests', fn ($r) => $r->whereNotIn('stage', self::CLOSED)->where('next_follow_up_at', '<=', now()->endOfDay())),
            default => $b,
        };
    }

    public function narrow(Builder $b, array $filters): Builder
    {
        if (isset($filters['destination'])) {
            $in = fn (string $kind) => array_map('strval', array_keys(array_filter($this->places()[$kind], fn ($p) => in_array($filters['destination'], $p, true))));
            // Une demande, un voyage vendu ou une envie notée.
            $b->where(fn ($w) => $w->whereHas('travelRequests', fn ($r) => $r->whereIn('destination', $in('requests')))
                ->orWhereHas('tripFiles', fn ($f) => $f->whereIn('circuit', $in('trips')))
                ->orWhereIn('contacts.id', array_map('intval', $in('wishes'))));
        }
        if (isset($filters['tag'])) {
            $b->whereJsonContains('tags', $filters['tag']);
        }
        if (isset($filters['country'])) {
            $b->whereIn('country', array_map('strval', array_keys(array_filter($this->countries(), fn ($c) => $c === $filters['country']))));
        }
        if (isset($filters['source'])) {
            $b->where('source', $filters['source']);
        }

        return $b;
    }

    /** Ce qui peut se choisir : seulement ce que les fiches de cette personne portent. */
    public function options(): array
    {
        $sort = function (array $names) {
            $names = array_values(array_unique($names));
            // « Autres » à la fin.
            usort($names, fn ($a, $b) => [$a === Places::UNKNOWN, Contact::searchable($a)] <=> [$b === Places::UNKNOWN, Contact::searchable($b)]);

            return $names;
        };
        $used = $this->mine()->distinct()->pluck('source')->all();

        return [
            'destinations' => $sort(array_merge([], ...array_values($this->places()['requests']), ...array_values($this->places()['trips']), ...array_values($this->places()['wishes']))),
            'tags' => array_map('strval', array_keys(Tags::all(fn ($q) => $q->visibleTo($this->user)))),
            'countries' => $sort(array_values($this->countries())),
            'sources' => array_values(array_map(fn ($s) => ['value' => $s->value, 'label' => $s->label()], array_filter(ContactSource::cases(), fn ($s) => in_array($s->value, $used, true)))),
        ];
    }

    private function mine(): Builder
    {
        return Contact::query()->visibleTo($this->user)->whereNull('anonymized_at');
    }

    private function places(): array
    {
        return $this->places ??= (function () {
            $of = fn ($texts) => collect($texts)->map(fn ($t) => ($p = Places::country($t)) ? explode(', ', $p) : [])->all();
            $whole = fn ($q, string $column) => $q->visibleTo($this->user)->whereIn('contact_id', $this->mine()->select('id'))->whereNotNull($column)->distinct()->pluck($column, $column);

            return [
                'requests' => $of($whole(TravelRequest::query(), 'destination')),
                'trips' => $of($whole(TripFile::query(), 'circuit')),
                'wishes' => $of($this->mine()->whereNotNull('preferences')->pluck('preferences', 'id')->map(fn ($p) => $p['destinations'] ?? null)),
            ];
        })();
    }

    /** « france » et « France » sont le même pays. */
    private function countries(): array
    {
        if ($this->countries === null) {
            $this->countries = [];
            $first = [];
            foreach ($this->mine()->whereNotNull('country')->distinct()->orderBy('country')->pluck('country') as $written) {
                $known = Places::country($written);
                $name = $known && $known !== Places::UNKNOWN ? $known : trim($written);
                if ($name !== '') {
                    $this->countries[$written] = $first[Contact::searchable($name)] ??= $name;
                }
            }
        }

        return $this->countries;
    }
}
