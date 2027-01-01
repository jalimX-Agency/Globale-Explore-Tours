<?php

namespace App\Services\Backup;

use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Services\PersonalData;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

/**
 * La base entière dans un fichier, et l'inverse. Une nouvelle table entre d'elle-même dans les copies : seules
 * celles de LEFT_OUT n'y sont pas.
 */
final class Snapshot
{
    /** Ce qui se refait seul, les sessions, et le registre des copies. */
    private const LEFT_OUT = ['migrations', 'cache', 'cache_locks', 'jobs', 'job_batches', 'failed_jobs', 'sessions', 'password_reset_tokens',
        'personal_access_tokens', 'login_tickets', 'trusted_devices', 'backups', 'alerts'];

    /**
     * Ce qu'un retour ne touche pas. Un mot de passe changé, un accès coupé, un compte bancaire corrigé ou une
     * désinscription ne doivent pas revenir en arrière ; le journal ne perd jamais une ligne.
     */
    private const PRESENT = ['users', 'activity_logs', 'settings', 'newsletter_subscribers'];

    /** Ces liens ne sont pas dans la base : leurs lignes passent après celles qu'elles désignent. */
    private const MORPHS = ['exchanges' => 'exchangeable', 'tasks' => 'taskable'];

    private const BATCH = 200;

    /** @return list<string> les tables, chacune après celles dont elle dépend */
    private static function tables(): array
    {
        $names = array_values(array_diff(Schema::getTableListing(Schema::getCurrentSchemaName(), false), self::LEFT_OUT));
        sort($names);
        $needs = [];
        foreach ($names as $t) {
            $needs[$t] = array_column(self::links($t), 'table');
            if (isset(self::MORPHS[$t])) {
                array_push($needs[$t], 'contacts', 'travel_requests', 'quotes', 'trip_files');
            }
        }
        $done = [];
        while ($left = array_diff($names, $done)) {
            $ready = array_filter($left, fn ($t) => ! array_diff(array_intersect($needs[$t], $names), $done, [$t]));
            $ready || throw new RuntimeException('Tables liées en boucle : '.implode(', ', $left));
            array_push($done, ...array_values($ready));
        }

        return $done;
    }

    /** @return list<array{column: string, table: string, nullable: bool}> */
    private static function links(string $table): array
    {
        static $known = [];

        return $known[$table] ??= (function () use ($table) {
            $nullable = array_column(Schema::getColumns($table), 'nullable', 'name');

            return array_map(fn ($f) => ['column' => $f['columns'][0], 'table' => $f['foreign_table'], 'nullable' => $nullable[$f['columns'][0]]], Schema::getForeignKeys($table));
        })();
    }

    /** Une seule photo de la base, même si quelqu'un écrit pendant la lecture. @return array{counts: array, documents: list} */
    public static function write(string $to): array
    {
        return DB::transaction(function () use ($to) {
            if (DB::getDriverName() === 'pgsql' && DB::transactionLevel() === 1) {
                DB::statement('set transaction isolation level repeatable read');
            }
            $query = fn (string $t) => DB::table($t)->when($t === 'documents', fn ($q) => $q->whereNotNull('saved_at')->whereNull('deleted_at'));
            $tables = self::tables();
            $counts = array_combine($tables, array_map(fn ($t) => $query($t)->count(), $tables));
            $documents = [];

            $out = gzopen($to, 'wb6') ?: throw new RuntimeException('Écriture impossible.');
            $line = function (array $data) use ($out) {
                $json = json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)."\n";
                gzwrite($out, $json) === strlen($json) || throw new RuntimeException('Écriture impossible.');
            };
            try {
                $line(['at' => now()->toIso8601String(), 'app_key' => config('app.key'), 'previous_keys' => array_values(config('app.previous_keys', [])),
                    'tables' => $counts, 'paid_cents' => (int) DB::table('trip_payments')->sum('amount_cents')]);
                foreach ($tables as $t) {
                    foreach ($query($t)->cursor() as $row) {
                        $row = (array) $row;
                        $line([$t, $row]);
                        if ($t === 'documents') {
                            $documents[] = [$row['path'], (int) $row['parts']];
                        }
                    }
                }
            } finally {
                gzclose($out);
            }

            return ['counts' => ['clients' => $counts['contacts'], 'trips' => $counts['trip_files'], 'documents' => $counts['documents']], 'documents' => $documents];
        });
    }

    /** Remet la copie dans des tables à part, compte tout, vérifie les liens, puis efface l'essai. */
    public static function trial(Copy $copy): void
    {
        $as = fn (string $t) => "essai_$t";
        $tables = self::tables();
        $pg = DB::getDriverName() === 'pgsql';
        try {
            foreach ($tables as $t) {
                DB::statement($pg
                    ? "create temporary table \"{$as($t)}\" (like \"$t\" including defaults including constraints including indexes)"
                    : "create temporary table \"{$as($t)}\" as select * from \"$t\" where 0");
            }
            self::fill($copy, $tables, $as);
            self::check($copy, $tables, $as);
        } finally {
            foreach ($tables as $t) {
                rescue(fn () => DB::statement("drop table if exists \"{$as($t)}\""));
            }
        }
    }

    /**
     * Tout le CRM revient à la copie, ou rien. `everything` : sur un CRM neuf, comptes et journal compris.
     *
     * @param  list<int>  $without  des clients à laisser effacés, avec ce qui allait avec
     */
    public static function restore(Copy $copy, bool $everything = false, array $without = []): void
    {
        $since = fn (string $action) => $everything ? [] : ActivityLog::query()->where('action', $action)->where('created_at', '>=', self::takenAt($copy))->pluck('created_at', 'subject_id')->all();
        // Effacé à la demande de la personne, ou parce que le délai est passé : aucun retour ne le ramène.
        $without = array_values(array_unique([...$without, ...array_keys($since('contact.erased'))]));
        $nameless = $since('contact.anonymized');
        $gone = $without ? self::owned($copy, $without) : [];
        $skip = [];
        $addresses = [];
        foreach ($gone as [, $t, $row]) {
            $skip[$t][$row['id']] = true;
            $t === 'contacts' && filled($row['email_normalized'] ?? null) && $addresses[] = $row['email_normalized'];
        }

        DB::transaction(function () use ($copy, $everything, $skip, $nameless, $addresses) {
            $all = self::tables();
            $tables = $everything ? $all : array_values(array_diff($all, self::PRESENT));
            $optedOut = $everything ? [] : DB::table('contacts')->where('opted_out', true)->pluck('opted_out_at', 'id')->all();
            $references = $everything ? [] : self::todaysReferences();

            foreach (array_reverse($tables) as $t) {
                DB::table($t)->delete();
            }
            self::fill($copy, $tables, fn (string $t) => $t, $skip);
            self::check($copy, $tables, fn (string $t) => $t, $skip);
            self::sequences($tables);
            if ($everything) {
                return;
            }

            foreach ($optedOut as $id => $at) {
                DB::table('contacts')->where('id', $id)->update(['opted_out' => true, 'opted_out_at' => $at]);
            }
            // Les messages du site que personne n'avait reliés à leur fiche portent la même adresse.
            DB::table('site_messages')->whereNull('contact_id')->whereNull('travel_request_id')->whereIn(DB::raw('lower(email)'), $addresses)->delete();
            foreach (Contact::query()->whereKey(array_keys($nameless))->whereNull('anonymized_at')->get() as $c) {
                $c->anonymized_at = $nameless[$c->id];
                PersonalData::strip($c, again: true);
            }
            // Le compte dit qui peut entrer aujourd'hui : la fiche d'apporteur suit. Sans fiche, plus d'accès.
            DB::table('apporteurs')->whereIn('user_id', DB::table('users')->where('active', false)->select('id'))->update(['active' => false]);
            DB::table('users')->where('role', 'apporteur')->whereNotIn('id', DB::table('apporteurs')->whereNotNull('user_id')->select('user_id'))->update(['active' => false]);
            // Un numéro donné aujourd'hui est peut-être déjà chez un client : il ne ressert pas.
            foreach (array_diff($references, self::todaysReferences()) as $reference) {
                ActivityLog::record('quote.erased', null, null, ['reference' => $reference]);
            }
        });
    }

    /**
     * Des clients effacés, avec tout ce qui leur appartenait, sous les mêmes numéros.
     *
     * @param  list<int>  $contacts
     * @return list<int> ceux qui sont revenus
     */
    public static function recover(Copy $copy, array $contacts): array
    {
        $contacts = array_values(array_diff($contacts, DB::table('contacts')->whereIn('id', $contacts)->pluck('id')->all()));

        return DB::transaction(function () use ($copy, $contacts) {
            $back = [];
            foreach (self::owned($copy, $contacts) as [, $t, $row]) {
                if ($t === 'documents') {
                    DB::table($t)->where('id', $row['id'])->whereNotNull('deleted_at')->delete(); // effacé, pas encore nettoyé
                }
                $row = self::mend($t, $row, fn (string $target, $id) => DB::table($target)->where('id', $id)->exists());
                if ($row === null || DB::table($t)->where('id', $row['id'])->exists()) {
                    continue;
                }
                DB::table($t)->insert(array_intersect_key($row, array_flip(Schema::getColumnListing($t))));
                if ($t === 'contacts') {
                    $back[] = $row['id'];
                }
            }

            return $back;
        });
    }

    /**
     * Ce que valaient ces clients dans la copie.
     *
     * @param  list<int>  $contacts
     * @return array<int, array{name: string, requests: int, quotes: int, trips: int, documents: int, paths: list}>
     */
    public static function describe(Copy $copy, array $contacts): array
    {
        $out = [];
        $quotes = [];
        foreach (self::owned($copy, $contacts) as [$contact, $t, $row]) {
            if ($t === 'contacts') {
                $out[$contact] = ['name' => (new Contact)->forceFill($row)->fullName(), 'requests' => 0, 'quotes' => 0, 'trips' => 0, 'documents' => 0, 'paths' => []];
            } elseif ($t === 'quotes') {
                $quotes[$contact][$row['reference']] = true;
                $out[$contact]['quotes'] = count($quotes[$contact]);
            } elseif ($key = ['travel_requests' => 'requests', 'trip_files' => 'trips', 'documents' => 'documents'][$t] ?? null) {
                $out[$contact][$key]++;
                if ($t === 'documents') {
                    $out[$contact]['paths'][] = [$row['path'], (int) $row['parts']];
                }
            }
        }

        return $out;
    }

    /**
     * Ce qui n'existe pas dans la copie, et que le retour ferait disparaître ; et les clients que quelqu'un a effacés depuis.
     * Un client absent sans avoir été effacé a disparu avec un retour : annuler ce retour doit le ramener.
     */
    public static function losses(Copy $copy): array
    {
        $kinds = ['contacts' => 'clients', 'travel_requests' => 'requests', 'quotes' => 'quotes', 'trip_files' => 'trips', 'trip_payments' => 'payments', 'documents' => 'documents', 'exchanges' => 'exchanges'];
        $then = array_fill_keys(array_keys($kinds), []);
        foreach ($copy->rows() as [$t, $row]) {
            if (isset($then[$t])) {
                $then[$t][$row['id']] = true;
            }
        }
        $lost = [];
        foreach ($kinds as $t => $kind) {
            $now = DB::table($t)->when($t === 'documents', fn ($q) => $q->whereNotNull('saved_at')->whereNull('deleted_at'))->pluck('id');
            $lost[$kind] = $now->reject(fn ($id) => isset($then[$t][$id]))->count();
            if ($t === 'contacts') {
                $erased = ActivityLog::query()->where('action', 'contact.deleted')->where('created_at', '>=', self::takenAt($copy))->pluck('subject_id')
                    ->map(fn ($id) => (int) $id)->unique()->diff($now)->filter(fn ($id) => isset($then[$t][$id]))->values()->all();
            }
        }

        return ['lost' => $lost, 'erased' => array_map(fn ($id, $c) => ['id' => $id, 'name' => $c['name']], array_keys($d = self::describe($copy, $erased)), $d)];
    }

    /** L'heure de la copie, écrite comme la base écrit les siennes. */
    private static function takenAt(Copy $copy): Carbon
    {
        return Carbon::parse($copy->header['at'])->timezone(config('app.timezone'));
    }

    /** @return list<array{0: int, 1: string, 2: array}> [client, table, ligne] : les lignes qui partent avec ces clients */
    private static function owned(Copy $copy, array $contacts): array
    {
        $of = ['contacts' => array_combine($contacts, $contacts)];
        $morphs = array_map(fn ($m) => (new $m)->getTable(), array_combine($m = [Contact::class, TravelRequest::class, TripFile::class], $m));
        $parents = ['travel_requests' => ['contact_id' => 'contacts'], 'quotes' => ['travel_request_id' => 'travel_requests'], 'quote_lines' => ['quote_id' => 'quotes'],
            'trip_files' => ['contact_id' => 'contacts'], 'site_messages' => ['contact_id' => 'contacts', 'travel_request_id' => 'travel_requests'],
            'exchanges' => ['trip_file_id' => 'trip_files', 'travel_request_id' => 'travel_requests'], 'tasks' => []]
            + ['documents' => ['trip_file_id' => 'trip_files', 'contact_id' => 'contacts']]
            + array_fill_keys(['trip_payments', 'travelers', 'partner_trip_file', 'commission_payout_lines'], ['trip_file_id' => 'trip_files']);
        $out = [];
        foreach ($copy->rows() as [$t, $row]) {
            $owner = $t === 'contacts' ? ($of['contacts'][$row['id']] ?? null) : null;
            foreach ($parents[$t] ?? [] as $column => $table) {
                $owner ??= $of[$table][$row[$column] ?? 0] ?? null;
            }
            if ($owner === null && isset(self::MORPHS[$t])) {
                $table = $morphs[$row[self::MORPHS[$t].'_type'] ?? ''] ?? null;
                $owner = $table ? $of[$table][$row[self::MORPHS[$t].'_id']] ?? null : null;
            }
            if ($owner !== null) {
                $of[$t][$row['id']] = $owner;
                $out[] = [$owner, $t, $row];
            }
        }

        return $out;
    }

    /** Un lien vers une ligne absente se vide ; si la ligne ne peut pas s'en passer, elle ne revient pas. */
    private static function mend(string $table, array $row, callable $exists): ?array
    {
        foreach (self::links($table) as $l) {
            if (($row[$l['column']] ?? null) !== null && ! $exists($l['table'], $row[$l['column']])) {
                if (! $l['nullable']) {
                    return null;
                }
                $row[$l['column']] = null;
            }
        }

        return $row;
    }

    private static function fill(Copy $copy, array $tables, callable $as, array $skip = []): void
    {
        $columns = array_combine($tables, array_map(fn ($t) => array_flip(Schema::getColumnListing($t)), $tables));
        $batch = [];
        $current = null;
        $flush = function () use (&$batch, &$current, $as) {
            if ($batch) {
                DB::table($as($current))->insert($batch);
            }
            $batch = [];
        };
        foreach ($copy->rows() as [$t, $row]) {
            if (! isset($columns[$t]) || isset($skip[$t][$row['id'] ?? 0])) {
                continue; // une table disparue depuis, ou gardée telle qu'aujourd'hui
            }
            if ($t !== $current || count($batch) === self::BATCH) {
                $flush();
                $current = $t;
            }
            if ($skip) {
                $row = self::mend($t, $row, fn (string $target, $id) => ! isset($skip[$target][$id]));
            }
            if ($row !== null) {
                $batch[] = array_intersect_key($row, $columns[$t]);
            }
        }
        $flush();
    }

    /** Autant de lignes et d'argent que dans la copie, et aucun lien vers rien. */
    private static function check(Copy $copy, array $tables, callable $as, array $skip = []): void
    {
        foreach ($tables as $t) {
            $want = ($copy->header['tables'][$t] ?? 0) - count($skip[$t] ?? []);
            $have = DB::table($as($t))->count();
            $have === $want || throw new RuntimeException("$t : $have lignes au lieu de $want.");
            foreach (self::links($t) as $l) {
                if (in_array($l['table'], $tables, true)) {
                    DB::table($as($t).' as a')->whereNotNull("a.{$l['column']}")
                        ->whereNotExists(fn ($q) => $q->from($as($l['table']).' as b')->whereColumn('b.id', "a.{$l['column']}"))
                        ->exists() && throw new RuntimeException("$t : un lien vers {$l['table']} ne mène à rien.");
                }
            }
        }
        if (empty($skip['trip_payments'])) {
            (int) DB::table($as('trip_payments'))->sum('amount_cents') === (int) $copy->header['paid_cents'] || throw new RuntimeException('Le total des paiements est différent.');
        }
    }

    /** PostgreSQL : le prochain numéro reste au-dessus de tous ceux déjà donnés, y compris ceux qui viennent de disparaître. */
    private static function sequences(array $tables): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }
        foreach ($tables as $t) {
            $sequence = Schema::hasColumn($t, 'id') ? DB::scalar('select pg_get_serial_sequence(?, ?)', [$t, 'id']) : null;
            if ($sequence) {
                DB::select("select setval('$sequence', greatest((select last_value from $sequence), (select coalesce(max(id), 1) from \"$t\")))");
            }
        }
    }

    /** @return list<string> */
    private static function todaysReferences(): array
    {
        $today = 'GE-'.now()->format('Ymd').'-%';

        return DB::table('quotes')->where('reference', 'like', $today)->pluck('reference')
            ->merge(DB::table('trip_files')->where('reference', 'like', $today)->pluck('reference'))->unique()->values()->all();
    }
}
