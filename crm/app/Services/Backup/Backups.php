<?php

namespace App\Services\Backup;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Backup;
use App\Models\Contact;
use App\Models\Document;
use App\Models\Setting;
use App\Models\User;
use App\Services\DocumentStore;
use App\Services\TwoFactor;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Les sauvegardes : une copie par nuit, gardée 30 jours hors de l'hébergeur. Une copie avance par petites étapes,
 * chacune assez courte pour une requête : le site rappelle jusqu'à la fin.
 */
final class Backups
{
    /** Une étape rend la main au bout de ce temps, en secondes. */
    private const STEP_SECONDS = 12;

    private const ATTEMPTS = 3;

    /** Au-delà, une copie commencée ne sera jamais finie. */
    private const STALE_MINUTES = 30;

    /** Un retour abandonné en route rouvre le CRM au bout de ce temps. */
    private const RETURN_MINUTES = 10;

    /** Une nuit manquée se voit le matin. */
    public const LATE_HOURS = 27;

    private const LOCK = 'sauvegarde';

    private const RETURNING = 'retour-en-cours';

    private const RETURNED = 'sauvegarde_retour';

    public const KEY_CHECKED = 'sauvegarde_cle_verifiee';

    public static function storageReady(): bool
    {
        return config('filesystems.disks.backups.driver') === 's3' || ! app()->isProduction();
    }

    public static function ready(): bool
    {
        return self::storageReady() && Sealed::ready();
    }

    private static function disk(): Filesystem
    {
        return Storage::disk('backups');
    }

    public static function last(): ?Backup
    {
        return Backup::query()->complete()->latest('taken_at')->latest('id')->first();
    }

    /** Celle qui est déjà en route continue ; sinon une nouvelle commence. */
    public static function start(string $kind, ?User $by = null): Backup
    {
        Backup::query()->where('state', 'en_cours')->where('updated_at', '<', now()->subMinutes(self::STALE_MINUTES))
            ->update(['state' => 'echouee', 'error' => 'La copie s\'est arrêtée en route.']);
        if ($kind !== Backup::BEFORE && $running = Backup::query()->where('state', 'en_cours')->latest('id')->first()) {
            return $running;
        }

        return Backup::create(['file' => now()->utc()->format('Y-m-d_His').'-'.Str::lower(Str::random(6)), 'kind' => $kind, 'taken_at' => now(), 'key_print' => Sealed::print(), 'created_by' => $by?->id]);
    }

    /** Une étape de plus. Un raté se retente au prochain appel, trois fois en tout. */
    public static function advance(Backup $b): Backup
    {
        $lock = Cache::lock(self::LOCK, 120);
        if ($b->state !== 'en_cours' || ! $lock->get()) {
            return $b;
        }
        try {
            $b->refresh();
            if ($b->state === 'en_cours') {
                match ($b->step) {
                    'donnees' => self::data($b),
                    'documents' => self::documents($b),
                    default => self::finish($b),
                };
            }
        } catch (\Throwable $e) {
            report($e);
            $b->attempts++;
            $b->fill($b->attempts >= self::ATTEMPTS ? ['state' => 'echouee', 'error' => self::why($b->step)] : [])->save();
        } finally {
            $lock->release();
        }

        return $b;
    }

    private static function why(string $step): string
    {
        return match ($step) {
            'documents' => 'Un document n\'a pas pu être copié.',
            'relecture' => 'La copie relue n\'était pas complète.',
            default => 'L\'espace de stockage n\'a pas répondu.',
        };
    }

    private static function data(Backup $b): void
    {
        $plain = Copy::temp();
        $sealed = Copy::temp();
        try {
            $seen = Snapshot::write($plain);
            Sealed::file($plain, $sealed);
            $in = fopen($sealed, 'rb');
            self::disk()->writeStream($b->dataPath(), $in) || throw new RuntimeException('Le stockage a refusé la copie.');
            is_resource($in) && fclose($in);
            $b->update($seen + ['size' => filesize($sealed), 'step' => 'documents', 'attempts' => 0]);
        } finally {
            @unlink($plain);
            @unlink($sealed);
        }
    }

    /** Un document ne change jamais : ceux des copies précédentes sont déjà là. Ils restent chiffrés, comme dans leur espace. */
    private static function documents(Backup $b): void
    {
        $known = self::stored($b);
        $until = microtime(true) + self::STEP_SECONDS;
        $list = $b->documents;
        for ($i = $b->copied; $i < count($list); $i++) {
            if (microtime(true) > $until) {
                $b->update(['copied' => $i, 'attempts' => 0]);

                return;
            }
            [$path, $parts] = $list[$i];
            if (isset($known[$path])) {
                continue;
            }
            try {
                for ($p = 0; $p < $parts; $p++) {
                    self::disk()->put(Backup::filePath($path, $p), self::fetch('documents', "$path/$p")) || throw new RuntimeException('Le stockage a refusé un document.');
                }
            } catch (\Throwable $e) {
                $b->update(['copied' => $i]);
                // Un stockage qui ne répond pas se retente. Un fichier qui n'existe plus, non : il ne doit pas priver
                // le reste du CRM de sa copie. On le dit, sauf si le document vient d'être supprimé.
                $here = Document::query()->where('path', $path)->exists();
                if ($here && self::whole($path, $parts)) {
                    throw $e;
                }
                $list[$i] = $here ? [$path, 0, 'perdu'] : [$path, 0];
                $b->update(['documents' => $list]);
            }
        }
        $b->update(['copied' => count($list), 'step' => 'relecture', 'attempts' => 0]);
    }

    private static function whole(string $path, int $parts): bool
    {
        return collect(range(0, $parts - 1))->every(fn ($p) => Storage::disk('documents')->exists("$path/$p") && Storage::disk('documents')->size("$path/$p") > 0);
    }

    /** @return list<string> les documents que le CRM annonce sans plus en avoir le fichier */
    public static function lost(Backup $b): array
    {
        return collect($b->documents)->filter(fn ($d) => isset($d[2]))->pluck(0)->values()->all();
    }

    /** Ce que la copie de la nuit doit faire savoir, ou null. Un fichier perdu ne se dit qu'une fois. */
    public static function trouble(Backup $b): ?string
    {
        if ($b->state === 'echouee') {
            return $b->error;
        }
        if ($b->state !== 'complete') {
            return null;
        }
        if (self::monthlyTrial($b) === false) {
            return 'La copie est faite, mais son essai de retour a échoué.';
        }
        $previous = Backup::query()->complete()->whereKeyNot($b->id)->latest('taken_at')->latest('id')->first();
        $new = count(array_diff(self::lost($b), $previous ? self::lost($previous) : []));

        return $new ? "La copie est faite, mais il manque le fichier de $new document".($new > 1 ? 's' : '').' dans le CRM.' : null;
    }

    private static function fetch(string $disk, string $path): string
    {
        $bytes = Storage::disk($disk)->get($path);

        return $bytes !== null && $bytes !== '' ? $bytes : throw new RuntimeException("$disk : fichier $path introuvable.");
    }

    /** @return array<string, true> les documents déjà rangés par les autres copies */
    private static function stored(Backup $except): array
    {
        return Backup::query()->complete()->whereKeyNot($except->id)->pluck('documents')->flatten(1)
            ->filter(fn ($d) => $d[1] > 0)->mapWithKeys(fn ($d) => [$d[0] => true])->all();
    }

    /** Relue depuis l'espace de stockage, jusqu'à la dernière ligne : c'est elle qui compte, pas ce qu'on croit avoir envoyé. */
    private static function finish(Backup $b): void
    {
        $copy = Copy::of($b);
        $seen = [];
        foreach ($copy->rows() as [$t]) {
            $seen[$t] = ($seen[$t] ?? 0) + 1;
        }
        $seen == array_filter($copy->header['tables']) || throw new RuntimeException('Copie incomplète.');
        $meta = Sealed::text(json_encode($b->only(['file', 'kind', 'counts', 'documents', 'size', 'key_print']) + ['taken_at' => $b->taken_at->toIso8601String()], JSON_THROW_ON_ERROR));
        self::disk()->put($b->metaPath(), $meta) || throw new RuntimeException('Le stockage a refusé la fiche de la copie.');
        $b->update(['state' => 'complete', 'error' => null]);
        rescue(fn () => self::purge());
    }

    /** Les copies de plus de 30 jours, puis les documents qu'aucune copie ne cite plus. La dernière complète reste toujours. */
    private static function purge(): void
    {
        $old = Backup::query()->where('taken_at', '<', now()->subDays(config('backups.keep_days')))->whereKeyNot(self::last()?->id)->get();
        if ($old->isEmpty()) {
            return;
        }
        $kept = Backup::query()->whereNotIn('id', $old->modelKeys())->whereNotNull('documents')->pluck('documents')->flatten(1)->pluck(0)->flip();
        foreach ($old as $b) {
            foreach ($b->documents ?? [] as [$path, $parts]) {
                if (! $kept->has($path)) {
                    for ($p = 0; $p < $parts; $p++) {
                        self::disk()->delete(Backup::filePath($path, $p));
                    }
                }
            }
            self::disk()->delete([$b->metaPath(), $b->dataPath()]);
            $b->delete(); // en dernier : si le stockage refuse encore, on réessaie demain
        }
    }

    /** Un CRM neuf retrouve ses copies en lisant l'espace de stockage. */
    public static function sync(): void
    {
        $known = Backup::query()->pluck('file')->flip();
        foreach (self::disk()->files('copies') as $path) {
            if (! str_ends_with($path, '.meta') || $known->has(basename($path, '.meta'))) {
                continue;
            }
            $meta = rescue(fn () => json_decode(Sealed::openText((string) self::disk()->get($path)), true, flags: JSON_THROW_ON_ERROR));
            if ($meta) {
                Backup::create($meta + ['state' => 'complete', 'step' => 'relecture', 'copied' => count($meta['documents'])]);
            }
        }
    }

    /** Une copie faite avec une autre clé ne s'ouvre plus. */
    public static function openable(Backup $b): bool
    {
        return $b->state === 'complete' && Sealed::ready() && $b->key_print === Sealed::print();
    }

    /** Remise en place à part, documents compris. Le CRM ne bouge pas. */
    public static function trial(Backup $b): bool
    {
        try {
            $copy = Copy::of($b);
            Snapshot::trial($copy);
            $there = array_flip(self::disk()->allFiles('files'));
            $files = collect($b->documents)->filter(fn ($d) => $d[1] > 0);
            foreach ($files as [$path, $parts]) {
                for ($p = 0; $p < $parts; $p++) {
                    isset($there[Backup::filePath($path, $p)]) || throw new RuntimeException("Le document $path manque.");
                }
            }
            if ($files->isNotEmpty()) {
                $path = $files->random()[0];
                DocumentStore::open(self::fetch('backups', Backup::filePath($path, 0)), "$path/0", $copy->appKeys()) ?? throw new RuntimeException("Le document $path ne s'ouvre pas.");
            }
            $ok = true;
        } catch (\Throwable $e) {
            report($e);
            $ok = false;
        }
        $b->update(['tested_at' => now(), 'test_ok' => $ok]);

        return $ok;
    }

    /** L'essai du mois, après la première copie réussie du mois. */
    public static function monthlyTrial(Backup $b): ?bool
    {
        return Backup::query()->where('test_ok', true)->where('tested_at', '>=', now()->startOfMonth())->exists() ? null : self::trial($b);
    }

    /** Les fichiers de ces documents reviennent dans leur espace. Rend le nombre de ceux qui attendent encore. */
    private static function bring(array $documents, ?float $until = null): int
    {
        $store = Storage::disk('documents');
        foreach ($documents as $i => [$path, $parts]) {
            for ($p = 0; $p < $parts; $p++) {
                if ($until && microtime(true) > $until) {
                    return count($documents) - $i;
                }
                $store->exists("$path/$p") || $store->put("$path/$p", self::fetch('backups', Backup::filePath($path, $p)));
            }
        }

        return 0;
    }

    /** @return Collection<int, array> les clients effacés dont une copie se souvient, le plus récent d'abord */
    public static function erased(?Backup $only = null): Collection
    {
        $copies = $only ? collect([$only]) : Backup::query()->complete()->latest('taken_at')->latest('id')->get()->filter(fn ($b) => self::openable($b));
        if ($copies->isEmpty()) {
            return collect();
        }
        $gone = ActivityLog::query()->where('action', 'contact.deleted')->where('created_at', '>=', $copies->min('taken_at'))->latest('id')->get()->unique('subject_id')
            ->whereNotIn('subject_id', DB::table('contacts')->pluck('id'));
        $by = User::query()->whereKey($gone->pluck('user_id')->filter()->unique())->pluck('name', 'id');
        // La dernière copie d'avant l'effacement est celle où la fiche est la plus à jour.
        $groups = $gone->groupBy(fn (ActivityLog $l) => $copies->first(fn (Backup $b) => $b->taken_at < $l->created_at)?->id ?? 0)->forget(0);

        return $groups->flatMap(function ($logs, $id) use ($copies, $by) {
            $found = Snapshot::describe(Copy::of($copies->firstWhere('id', $id)), $logs->pluck('subject_id')->map(fn ($i) => (int) $i)->all());

            return $logs->filter(fn ($l) => isset($found[$l->subject_id]))->map(fn (ActivityLog $l) => ['id' => (int) $l->subject_id, 'copy' => (int) $id, 'at' => $l->created_at->toIso8601String(), 'by' => $by[$l->user_id] ?? null]
                + array_diff_key($found[$l->subject_id], ['paths' => 0]));
        })->sortByDesc('at')->values();
    }

    /**
     * @param  list<array{id: int, copy: int}>  $wanted
     * @return list<int>
     */
    public static function recover(array $wanted): array
    {
        $back = [];
        foreach (collect($wanted)->groupBy('copy') as $id => $some) {
            $b = Backup::query()->complete()->findOrFail($id);
            $copy = Copy::of($b);
            $ids = $some->pluck('id')->map(fn ($i) => (int) $i)->all();
            // Les fichiers d'abord : une fiche ne doit pas annoncer un document absent.
            self::bring(collect(Snapshot::describe($copy, $ids))->pluck('paths')->flatten(1)->all());
            DB::transaction(function () use ($copy, $ids, $b, &$back) {
                foreach (Snapshot::recover($copy, $ids) as $contact) {
                    ActivityLog::create(['user_id' => auth()->id(), 'action' => 'contact.recovered', 'subject_type' => (new Contact)->getMorphClass(), 'subject_id' => $contact, 'after' => ['copy' => $b->taken_at->toIso8601String()], 'ip' => ActivityLog::visitorIp()]);
                    $back[] = $contact;
                }
            });
        }

        return $back;
    }

    // ---- Revenir à une date -------------------------------------------------------------------------------------

    /** Le CRM se ferme aux autres le temps du retour ; les demandes du site attendent chez lui. */
    public static function returning(): ?array
    {
        return Cache::get(self::RETURNING);
    }

    /** @param list<int> $without */
    public static function beginReturn(Backup $to, User $by, array $without): Backup
    {
        $now = self::returning();
        if ($now && $now['user'] !== $by->id) {
            abort(409, 'Un autre retour est déjà en cours.');
        }
        self::openable($to) || abort(422, 'Cette copie ne peut pas être ouverte.');
        $before = self::start(Backup::BEFORE, $by);
        self::hold(['to' => $to->id, 'before' => $before->id, 'user' => $by->id, 'without' => $without]);
        foreach (User::query()->whereKeyNot($by->id)->get() as $other) {
            TwoFactor::signOut($other);
        }

        return $before;
    }

    private static function hold(array $what): void
    {
        Cache::put(self::RETURNING, $what, now()->addMinutes(self::RETURN_MINUTES));
    }

    public static function cancelReturn(): void
    {
        Cache::forget(self::RETURNING);
    }

    /**
     * Une étape du retour : la copie de maintenant, les documents, puis la base d'un seul coup.
     *
     * @return array{step: string, left?: int}
     */
    public static function continueReturn(User $by): array
    {
        $r = self::returning();
        abort_unless($r && $r['user'] === $by->id, 409, 'Le retour s\'est arrêté. Rien n\'a changé : recommencez.');
        self::hold($r);
        $before = Backup::query()->findOrFail($r['before']);
        $to = Backup::query()->findOrFail($r['to']);

        if ($before->state === 'en_cours') {
            $before = self::advance($before);
        }
        if ($before->state === 'echouee') {
            self::cancelReturn();
            abort(422, "La copie de maintenant n'a pas pu se faire. Rien n'a changé dans le CRM.");
        }
        if ($before->state === 'en_cours') {
            return ['step' => 'before'];
        }

        try {
            if ($left = self::bring($to->documents, microtime(true) + self::STEP_SECONDS)) {
                return ['step' => 'documents', 'left' => $left];
            }
            $copy = Copy::of($to);
            $undo = (self::returned()['before'] ?? null) === $to->id;
            DB::transaction(function () use ($copy, $r, $to, $before, $undo) {
                Snapshot::restore($copy, without: $r['without']);
                Setting::updateOrCreate(['key' => self::RETURNED], ['value' => $undo ? '' : json_encode(['to' => $to->taken_at->toIso8601String(), 'before' => $before->id, 'at' => now()->toIso8601String()])]);
                ActivityLog::record('backup.returned', null, null, ['to' => $to->taken_at->toIso8601String(), 'before' => $before->id]);
            });
        } catch (\Throwable $e) {
            report($e);
            self::cancelReturn();
            abort(422, "Le retour n'a pas abouti. Rien n'a changé dans le CRM.");
        }
        self::cancelReturn();
        rescue(fn () => self::clearFiles($before, $to));

        return ['step' => 'done'];
    }

    /** Les fichiers des documents disparus avec le retour, et ceux ramenés pour un client resté effacé ; les copies les gardent 30 jours. */
    private static function clearFiles(Backup $before, Backup $to): void
    {
        $here = Document::withTrashed()->pluck('path')->flip();
        foreach ([...$before->documents, ...$to->documents] as [$path, $parts]) {
            for ($p = 0; ! $here->has($path) && $p < $parts; $p++) {
                Storage::disk('documents')->delete("$path/$p");
            }
        }
    }

    /** Le dernier retour, tant qu'on peut encore l'annuler. */
    public static function returned(): ?array
    {
        $r = json_decode(Setting::read(self::RETURNED) ?? '', true);

        return $r && Backup::query()->complete()->whereKey($r['before'])->exists() ? $r : null;
    }

    /** Sur un CRM neuf : tout, comptes compris. */
    public static function rebuild(Copy $copy, array $documents, callable $file): void
    {
        foreach ($documents as [$path, $parts]) {
            for ($p = 0; $p < $parts; $p++) {
                Storage::disk('documents')->put("$path/$p", $file($path, $p));
            }
        }
        Snapshot::restore($copy, everything: true);
    }

    // ---- Dire où on en est --------------------------------------------------------------------------------------

    /** @return list<string> ceux qu'un échec concerne */
    public static function toWarn(): array
    {
        return User::query()->where('active', true)->whereIn('role', [Role::Direction->value, Role::TechAdmin->value])->pluck('email')->all();
    }

    /** Pour l'email du matin : une nuit sans copie, dont personne n'a encore rien dit. */
    public static function missed(): ?array
    {
        $last = self::last();
        if (! self::ready() || ! $last || $last->taken_at > now()->subHours(self::LATE_HOURS)
            || Backup::query()->where('state', 'echouee')->where('kind', Backup::NIGHT)->where('taken_at', '>', now()->subHours(12))->exists()) {
            return null;
        }

        return ['to' => self::toWarn(), 'last' => $last->taken_at->toIso8601String(), 'why' => 'Aucune copie n\'a été lancée cette nuit.', 'copied' => false];
    }

    /** ok, late, failed ou setup */
    public static function health(): string
    {
        $last = self::last();
        if (! self::ready() || ! $last) {
            return 'setup';
        }
        $newest = Backup::query()->where('state', '!=', 'en_cours')->latest('taken_at')->latest('id')->first();

        return $newest->state === 'echouee' ? 'failed' : ($last->taken_at < now()->subHours(self::LATE_HOURS) ? 'late' : 'ok');
    }
}
