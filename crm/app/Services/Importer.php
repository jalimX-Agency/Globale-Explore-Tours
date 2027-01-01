<?php

namespace App\Services;

use App\Enums\TripFileStatus;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\Document;
use App\Models\Exchange;
use App\Models\Import;
use App\Models\Task;
use App\Models\Traveler;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\TripPayment;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Reprise d'un fichier d'anciens clients et voyages. Le site lit le fichier et propose le sens des colonnes ;
 * ici on reconnaît les clients, on ajoute tout ou rien, et on sait tout retirer.
 */
final class Importer
{
    public const MAX_ROWS = 5000;

    private const BATCH = 500;

    // ---- Reconnaître --------------------------------------------------------------------------------------------

    /** @var array<string, object> */
    private array $byEmail = [];

    /** @var array<string, object> */
    private array $byPhone = [];

    /** @var array<string, list<object>> */
    private array $byName = [];

    /** @var array<string, true> client et date de départ des voyages déjà là */
    private array $trips = [];

    public function __construct()
    {
        foreach (Contact::query()->orderByDesc('id')->toBase()->get(['id', 'first_name', 'last_name', 'email', 'phone', 'email_normalized', 'phone_e164', 'archived_at']) as $c) {
            // La fiche la plus ancienne l'emporte, et une fiche active sur une archivée.
            foreach ([['byEmail', $c->email_normalized], ['byPhone', $c->phone_e164]] as [$by, $key]) {
                if ($key !== null && (! isset($this->$by[$key]) || $c->archived_at === null || $this->$by[$key]->archived_at !== null)) {
                    $this->$by[$key] = $c;
                }
            }
            $this->byName[self::nameKey($c->first_name, $c->last_name)][] = $c;
        }
        foreach (TripFile::query()->where('status', '!=', TripFileStatus::Cancelled)->whereNotNull('departure_on')->toBase()->get(['contact_id', 'departure_on']) as $t) {
            $this->trips[$t->contact_id.' '.substr($t->departure_on, 0, 10)] = true;
        }
    }

    /** « Martin Julien » et « Julien MARTIN » sont le même nom. */
    private static function nameKey(?string $first, ?string $last): string
    {
        $words = preg_split('/[^a-z0-9]+/', Contact::searchable($first, $last), -1, PREG_SPLIT_NO_EMPTY);
        sort($words);

        return implode(' ', $words);
    }

    private function known(?string $email, ?string $phone): ?object
    {
        return $this->byEmail[ContactNormalizer::email($email) ?? ''] ?? $this->byPhone[ContactNormalizer::phone($phone) ?? ''] ?? null;
    }

    /** Pour chaque ligne : le client reconnu par son email ou son téléphone, sinon ceux qui portent ce nom. */
    public function check(array $rows): array
    {
        $shape = fn (object $c, array $r) => [
            'id' => $c->id, 'name' => trim($c->first_name.' '.$c->last_name), 'hint' => $c->email ?? $c->phone,
            'already' => isset($r['departure_on'], $this->trips[$c->id.' '.$r['departure_on']]),
        ];

        return array_map(function (array $r) use ($shape) {
            $c = $this->known($r['email'] ?? null, $r['phone'] ?? null);

            return [
                'contact' => $c ? $shape($c, $r) : null,
                'namesakes' => $c ? [] : array_map(fn ($n) => $shape($n, $r), array_slice(array_reverse($this->byName[self::nameKey($r['first_name'] ?? null, $r['last_name'] ?? null)] ?? []), 0, 3)),
            ];
        }, $rows);
    }

    // ---- Lire une ligne -----------------------------------------------------------------------------------------

    /** Le site a déjà vérifié ; une ligne qui ne tient pas arrête tout plutôt que d'entrer à moitié. */
    private static function clean(array $r): array
    {
        $no = fn (string $why) => throw new \DomainException('Ligne '.(int) ($r['line'] ?? 0)." : $why Rien n'a été importé.");
        $text = function (array $of, string $k, int $max = 255) {
            $v = is_scalar($of[$k] ?? null) ? trim((string) $of[$k]) : '';

            return $v === '' ? null : mb_substr($v, 0, $max);
        };
        $day = function (array $of, string $k) use ($no) {
            $v = $of[$k] ?? null;
            if ($v === null || $v === '') {
                return null;
            }
            $ok = is_string($v) && preg_match('/^(\d{4})-(\d\d)-(\d\d)$/', $v, $m) && checkdate((int) $m[2], (int) $m[3], (int) $m[1]) && $m[1] >= 1970 && $m[1] <= 2100;

            return $ok ? $v : $no('une date est illisible.');
        };
        $cents = function (array $of, string $k) use ($no) {
            $v = $of[$k] ?? null;

            return $v === null ? null : (is_int($v) && $v >= 0 && $v <= 1_000_000_000 ? $v : $no('un montant est illisible.'));
        };

        $out = [
            'client' => $text($r, 'client') ?? $no('le client manque.'), 'contact_id' => is_int($r['contact_id'] ?? null) ? $r['contact_id'] : null,
            'first_name' => $text($r, 'first_name'), 'last_name' => $text($r, 'last_name') ?? $no('le nom du client manque.'), 'civility' => $text($r, 'civility', 10),
            'email' => $text($r, 'email'), 'phone' => $text($r, 'phone', 40), 'address' => $text($r, 'address', 500), 'country' => $text($r, 'country', 100),
            'notes' => $text($r, 'notes', 2000), 'trip' => null,
        ];
        if ($out['email'] && ! filter_var($out['email'], FILTER_VALIDATE_EMAIL)) {
            $no('l\'email n\'est pas valable.');
        }
        if (is_array($t = $r['trip'] ?? null)) {
            $out['trip'] = [
                'name' => $text($t, 'name'), 'departure_on' => $day($t, 'departure_on') ?? $no('la date de départ manque.'), 'return_on' => $day($t, 'return_on'), 'sold_on' => $day($t, 'sold_on'),
                'travelers' => max(1, min(200, (int) ($t['travelers'] ?? 1))), 'total_cents' => $cents($t, 'total_cents'), 'paid_cents' => $cents($t, 'paid_cents'), 'again' => ($t['again'] ?? false) === true,
            ];
            if ($out['trip']['return_on'] && $out['trip']['return_on'] < $out['trip']['departure_on']) {
                $no('le retour est avant le départ.');
            }
        }

        return $out;
    }

    // ---- Ajouter ------------------------------------------------------------------------------------------------

    /** @param  array{uid: string, file_name: string, columns: array, answers: ?array, left: int, rows: list<array>}  $data */
    public function run(array $data, User $user): Import
    {
        $rows = array_map(self::clean(...), $data['rows']);

        return DB::transaction(function () use ($rows, $data, $user) {
            $import = Import::create(['uid' => $data['uid'], 'file_name' => $data['file_name'], 'columns' => $data['columns'], 'answers' => $data['answers'], 'counts' => [], 'created_by' => $user->id]);
            $n = ['trips' => 0, 'total_cents' => 0, 'created' => 0, 'known' => 0, 'already' => 0, 'left' => $data['left']];

            $contacts = [];
            foreach (collect($rows)->groupBy('client') as $key => $lines) {
                [$contacts[$key], $new] = $this->client($lines, $import, $user);
                $n[$new ? 'created' : 'known']++;
            }

            // Écrits par paquets, au fil de l'eau : des milliers de lignes gardées jusqu'à la fin dépassent la mémoire du serveur.
            $now = now()->toDateTimeString();
            $waiting = ['travelers' => [], 'trip_payments' => [], 'exchanges' => []];
            $write = function (string $table) use (&$waiting) {
                foreach (array_chunk($waiting[$table], self::BATCH) as $some) {
                    DB::table($table)->insert($some);
                }
                $waiting[$table] = [];
            };
            $numbers = [];
            foreach ($rows as $i => $r) {
                unset($rows[$i]);
                $c = $contacts[$r['client']];
                $file = null;
                if ($r['trip']) {
                    if (! $r['trip']['again'] && isset($this->trips[$c->id.' '.$r['trip']['departure_on']])) {
                        $n['already']++; // quelqu'un l'a ajouté pendant la vérification

                        continue;
                    }
                    $file = $this->trip($r['trip'], $c, $import, $user, $numbers);
                    foreach ($file->travelers as $t) {
                        $waiting['travelers'][] = ['trip_file_id' => $file->id, 'is_main' => (bool) $t->is_main, 'created_at' => $now, 'updated_at' => $now] + $t->only(['contact_id', 'first_name', 'last_name', 'nationality']);
                    }
                    foreach ($file->payments as $p) {
                        $waiting['trip_payments'][] = ['trip_file_id' => $file->id, 'amount_cents' => $p->amount_cents, 'received_on' => $p->received_on->toDateString(), 'method' => $p->method, 'note' => $p->note, 'created_by' => $user->id, 'created_at' => $now, 'updated_at' => $now];
                    }
                    $n['trips']++;
                    $n['total_cents'] += $file->total_cents;
                }
                // La fiche d'un client déjà connu ne change pas : seul son voyage s'y ajoute.
                if ($r['notes'] && ($file || $c->import_id === $import->id)) {
                    $waiting['exchanges'][] = ['channel' => 'note', 'direction' => 'interne', 'subject' => 'Repris du fichier importé', 'body' => $r['notes'], 'occurred_at' => $now, 'exchangeable_type' => $c->getMorphClass(),
                        'exchangeable_id' => $c->id, 'user_id' => $user->id, 'trip_file_id' => $file?->id, 'created_at' => $now, 'updated_at' => $now];
                }
                foreach ($waiting as $table => $lines) {
                    if (count($lines) >= self::BATCH) {
                        $write($table);
                    }
                }
            }
            array_map($write, array_keys($waiting));

            $import->update(['counts' => $n]);
            ActivityLog::record('import.created', $import, null, ['name' => $import->file_name, 'what' => self::what($n)]);

            return $import;
        });
    }

    /** @return array{0: Contact, 1: bool} */
    private function client(Collection $lines, Import $import, User $user): array
    {
        $known = $lines->pluck('contact_id')->filter()->first();
        if ($known && ! Contact::query()->whereKey($known)->exists()) {
            throw new \DomainException('Un client reconnu a été supprimé pendant la vérification. Revenez aux colonnes et vérifiez de nouveau. Rien n\'a été importé.');
        }
        foreach ($known ? [] : $lines as $r) {
            $known ??= $this->known($r['email'], $r['phone'])?->id;
        }
        if ($known) {
            return [Contact::query()->findOrFail($known), false];
        }

        // Une valeur absente d'une ligne se prend dans une autre ligne du même client.
        $c = new Contact(['source' => 'autre', 'created_by' => $user->id, 'updated_by' => $user->id, 'last_activity_at' => now()]);
        foreach (['civility', 'first_name', 'last_name', 'email', 'phone', 'address', 'country'] as $f) {
            $c->$f = $lines->pluck($f)->filter()->first();
        }
        $c->forceFill(['import_id' => $import->id])->save();

        return [$c, true];
    }

    private function trip(array $t, Contact $c, Import $import, User $user, array &$numbers): TripFile
    {
        $past = $t['departure_on'] < today()->toDateString();
        // Sans date de vente, une vente passée compte le jour du départ ; une vente à venir, aujourd'hui.
        $sold = Carbon::parse(min($t['sold_on'] ?? $t['departure_on'], today()->toDateString()))->setTime(12, 0);
        $total = $t['total_cents'] ?? $t['paid_cents'] ?? 0;
        $paid = $t['paid_cents'];

        $f = new TripFile([
            'reference' => self::number($sold, $numbers), 'contact_id' => $c->id, 'owner_id' => $user->id, 'circuit' => $t['name'],
            'departure_on' => $t['departure_on'], 'return_on' => $t['return_on'], 'total_cents' => $total,
        ]);
        $f->forceFill(['import_id' => $import->id, 'created_at' => $sold, 'updated_at' => now()]);
        $f->setRelation('quote', null);
        $f->setRelation('travelers', collect(range(0, $t['travelers'] - 1))->map(fn (int $i) => new Traveler($i > 0 ? [] : [
            'contact_id' => $c->id, 'first_name' => $c->first_name, 'last_name' => $c->last_name, 'nationality' => $c->nationality, 'is_main' => true,
        ])));
        $f->setRelation('payments', collect($paid > 0 ? [new TripPayment(['amount_cents' => $paid, 'received_on' => $sold->toDateString(), 'method' => TripPayment::UNKNOWN, 'note' => 'Repris du fichier importé'])] : []));
        // « 0 » pour un voyage déjà fait ne dit pas que le client doit tout ; pour un voyage à venir, si.
        $f->payment_unknown = $paid === null || ($paid === 0 && $past);
        $f->derive();
        $f->timestamps = false;
        $f->save();

        return $f;
    }

    /** Les numéros du jour de la vente, à la suite de ceux qui existent ; lus une seule fois par jour de vente. */
    private static function number(Carbon $day, array &$numbers): string
    {
        $prefix = substr($next = $numbers[$day->toDateString()] ?? ReferenceGenerator::next($day), 0, -4);
        $n = (int) substr($next, strlen($prefix));
        $numbers[$day->toDateString()] = $prefix.str_pad((string) ($n + 1), 4, '0', STR_PAD_LEFT);
        $n < 9999 || throw new \DomainException('Plus de 9 999 voyages ont la même date de vente : ajoutez la colonne de la date de vente. Rien n\'a été importé.');

        return $next;
    }

    private static function what(array $n): string
    {
        $s = fn (int $x, string $one) => $x.' '.$one.($x > 1 ? 's' : '');

        return implode(', ', array_filter([$n['trips'] ? $s($n['trips'], 'voyage') : null, $s($n['created'], $n['created'] > 1 ? 'nouveaux client' : 'nouveau client')]));
    }

    // ---- Annuler ------------------------------------------------------------------------------------------------

    /**
     * Ce qui part, et ce que l'équipe a utilisé depuis : cela reste, avec le voyage ou la fiche qui va avec.
     *
     * @return array{trips: Collection<int, int>, contacts: Collection<int, int>, kept: list<string>}
     */
    public static function undoing(Import $import): array
    {
        $contacts = $import->contacts()->pluck('id');
        $trips = $import->tripFiles()->pluck('contact_id', 'id');
        // Les numéros passent par l'import lui-même : une liste de milliers de numéros dépasserait ce qu'une requête accepte.
        $mine = fn (string $table) => fn ($q) => $q->select('id')->from($table)->where('import_id', $import->id);
        $of = fn (string $model) => (new $model)->getMorphClass();

        $touched = fn (string $model, string $table) => ActivityLog::query()->where('subject_type', $of($model))->whereIn('subject_id', $mine($table))->where('action', '!=', 'trip.status')->pluck('subject_id')
            ->concat(Task::query()->where('taskable_type', $of($model))->whereIn('taskable_id', $mine($table))->pluck('taskable_id'));
        $usedTrips = $touched(TripFile::class, 'trip_files')
            ->concat(Exchange::query()->whereIn('trip_file_id', $mine('trip_files'))->where('channel', '!=', 'note')->pluck('trip_file_id'))
            ->concat($import->tripFiles()->where(fn ($q) => $q->has('documents')->orHas('commissionLines')->orHas('partners'))->pluck('id'));
        $usedContacts = $touched(Contact::class, 'contacts')
            ->concat(TravelRequest::query()->whereIn('contact_id', $mine('contacts'))->pluck('contact_id'))
            ->concat(Exchange::query()->where('exchangeable_type', $of(Contact::class))->whereIn('exchangeable_id', $mine('contacts'))->where('direction', '!=', 'interne')->pluck('exchangeable_id'))
            ->concat(TripFile::query()->whereIn('contact_id', $mine('contacts'))->where(fn ($q) => $q->whereNull('import_id')->orWhere('import_id', '!=', $import->id))->pluck('contact_id'))
            ->concat(Document::query()->whereIn('contact_id', $mine('contacts'))->pluck('contact_id'))
            ->concat($usedTrips->map(fn ($id) => $trips[$id]))->unique()->flip();
        $usedTrips = $usedTrips->unique()->flip();

        $goneTrips = $trips->reject(fn ($contact, $id) => $usedTrips->has($id) || $usedContacts->has($contact))->keys();
        $goneContacts = $contacts->reject(fn ($id) => $usedContacts->has($id))->values();
        $keptPeople = $trips->except($goneTrips->all())->values()->concat($contacts->diff($goneContacts))->unique();

        return ['trips' => $goneTrips, 'contacts' => $goneContacts, 'kept' => Contact::query()->whereKey($keptPeople)->orderBy('id')->get()->map(fn (Contact $c) => $c->fullName())->all()];
    }

    public static function undo(Import $import): array
    {
        return DB::transaction(function () use ($import) {
            $import = Import::query()->lockForUpdate()->findOrFail($import->id);
            if ($import->cancelled_at) {
                throw new \DomainException('Cet import est déjà annulé.');
            }
            $gone = self::undoing($import);
            foreach ($gone['trips']->chunk(self::BATCH) as $ids) {
                Exchange::query()->whereIn('trip_file_id', $ids)->delete();
                TripFile::query()->whereKey($ids)->toBase()->delete(); // ses voyageurs et ses paiements suivent (cascade)
                ActivityLog::forget(TripFile::class, $ids);
            }
            foreach ($gone['contacts']->chunk(self::BATCH) as $ids) {
                Exchange::query()->where('exchangeable_type', (new Contact)->getMorphClass())->whereIn('exchangeable_id', $ids)->delete();
                Contact::query()->whereKey($ids)->toBase()->delete();
                ActivityLog::forget(Contact::class, $ids);
            }
            $import->update(['cancelled_at' => now()]);
            ActivityLog::record('import.cancelled', $import, null, ['name' => $import->file_name, 'what' => $gone['kept'] ? 'Gardé car utilisé depuis : '.count($gone['kept']).' client'.(count($gone['kept']) > 1 ? 's' : '') : null]);

            return ['trips' => $gone['trips']->count(), 'contacts' => $gone['contacts']->count(), 'kept' => $gone['kept']];
        });
    }
}
