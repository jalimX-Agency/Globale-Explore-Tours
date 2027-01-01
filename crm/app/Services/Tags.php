<?php

namespace App\Services;

use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\SavedFilter;
use Illuminate\Support\Facades\DB;

/** Les étiquettes, les mêmes pour toute l'équipe (6.1). Une étiquette existe tant qu'une fiche la porte. */
final class Tags
{
    public const LENGTH = 30;

    public static function key(string $name): string
    {
        return trim(preg_replace('/[^a-z0-9]+/', ' ', Contact::searchable($name))) ?: mb_strtolower(trim($name));
    }

    /** @return array<string, int> nom => nombre de fiches, par ordre alphabétique */
    public static function all(?callable $of = null): array
    {
        $counts = [];
        $contacts = Contact::query()->whereNotNull('tags')->when($of, $of);
        foreach ($contacts->pluck('tags') as $tags) {
            foreach ((array) $tags as $t) {
                $counts[$t] = ($counts[$t] ?? 0) + 1;
            }
        }
        uksort($counts, fn ($a, $b) => self::key((string) $a) <=> self::key((string) $b));

        return $counts;
    }

    /** Les noms tels qu'ils s'écriront : « fidele » devient « Fidèle » si l'équipe l'a déjà, et aucun ne se répète. */
    public static function settle(array $names): array
    {
        $known = [];
        foreach (array_keys(self::all()) as $t) {
            $known[self::key((string) $t)] ??= (string) $t;
        }
        $out = [];
        foreach ($names as $n) {
            $n = trim(preg_replace('/\s+/u', ' ', (string) $n));
            if ($n !== '') {
                $out[self::key($n)] ??= $known[self::key($n)] ?? $n;
            }
        }

        return array_values($out);
    }

    public static function put(Contact $c, array $tags): bool
    {
        $before = $c->tags ?? [];
        if ($before === $tags) {
            return false;
        }
        $c->forceFill(['tags' => $tags ?: null, 'updated_by' => auth()->id()])->save();
        ActivityLog::record('contact.tagged', $c, ['tags' => $before], ['tags' => $tags]);

        return true;
    }

    /**
     * Renommer ou retirer partout. Deux étiquettes au même nom n'en font plus qu'une.
     *
     * @param  array<string, string|null>  $changes  ancien nom => nouveau nom, ou null pour retirer
     */
    public static function change(array $changes): void
    {
        DB::transaction(function () use ($changes) {
            $counts = self::all();
            $changes = array_filter($changes, fn ($to, $from) => isset($counts[$from]) && $to !== (string) $from, ARRAY_FILTER_USE_BOTH);
            // Le nom écrit en dernier gagne : renommer « Fidele » en « Fidèle » ne rend pas l'ancien.
            $names = [];
            foreach ($counts as $t => $n) {
                if (! array_key_exists($t, $changes)) {
                    $names[self::key((string) $t)] = (string) $t;
                }
            }
            foreach ($changes as $from => $to) {
                if ($to !== null) {
                    $changes[$from] = $names[self::key($to)] ??= $to;
                }
            }
            $new = fn ($t) => array_key_exists($t, $changes) ? $changes[$t] : (string) $t;

            foreach (Contact::query()->whereNotNull('tags')->lazyById(200) as $c) {
                $tags = array_values(array_unique(array_filter(array_map($new, $c->tags ?? []), fn ($t) => $t !== null)));
                if ($tags !== $c->tags) {
                    Contact::query()->whereKey($c->id)->toBase()->update(['tags' => $tags ? json_encode($tags) : null]);
                }
            }
            foreach (SavedFilter::query()->get() as $f) {
                // Une étiquette retirée reste dans le filtre : il ne trouve plus personne, plutôt que tout le monde.
                if (isset($f->query['tag']) && $new($f->query['tag']) !== null && $new($f->query['tag']) !== $f->query['tag']) {
                    $f->update(['query' => ['tag' => $new($f->query['tag'])] + $f->query]);
                }
            }
            foreach ($changes as $from => $to) {
                ActivityLog::record($to === null ? 'tag.removed' : 'tag.renamed', null, ['name' => (string) $from], ['name' => $to ?? (string) $from, 'count' => $counts[$from]]);
            }
        });
    }
}
