<?php

namespace App\Services\Backup;

use App\Models\Backup;
use Generator;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/** Une copie ouverte, lue ligne à ligne : [table, colonnes]. Le fichier déchiffré disparaît avec cet objet. */
final class Copy
{
    /** @var array{at: string, app_key: string, previous_keys: list<string>, tables: array<string, int>, paid_cents: int} */
    public readonly array $header;

    private function __construct(private readonly string $path)
    {
        $first = $this->lines()->current();
        is_array($first) && isset($first['tables']) || throw new RuntimeException('Sauvegarde illisible.');
        $this->header = $first;
    }

    public static function of(Backup $b): self
    {
        $in = Storage::disk('backups')->readStream($b->dataPath()) ?? throw new RuntimeException('Le fichier de cette copie est introuvable.');

        return self::unseal(function (string $to) use ($in) {
            $out = fopen($to, 'wb');
            stream_copy_to_stream($in, $out);
            fclose($out);
            fclose($in);
        });
    }

    /** @param callable(string): void $fetch dépose le fichier chiffré à cet endroit */
    public static function unseal(callable $fetch): self
    {
        $sealed = self::temp();
        $plain = self::temp();
        try {
            $fetch($sealed);
            Sealed::openFile($sealed, $plain);

            return new self($plain);
        } catch (\Throwable $e) {
            @unlink($plain);
            throw $e;
        } finally {
            @unlink($sealed);
        }
    }

    public static function temp(): string
    {
        return tempnam(sys_get_temp_dir(), 'sav') ?: throw new RuntimeException('Aucun fichier temporaire possible.');
    }

    public function __destruct()
    {
        @unlink($this->path);
    }

    /** @return Generator<int, array{0: string, 1: array<string, mixed>}> */
    public function rows(): Generator
    {
        foreach ($this->lines() as $i => $line) {
            if ($i > 0) {
                yield $line;
            }
        }
    }

    /** @return list<string> les clés qui ouvrent les documents et les champs chiffrés de cette copie */
    public function appKeys(): array
    {
        return [$this->header['app_key'], ...$this->header['previous_keys']];
    }

    private function lines(): Generator
    {
        $in = gzopen($this->path, 'rb');
        try {
            while (($line = gzgets($in)) !== false) {
                yield json_decode($line, true, flags: JSON_THROW_ON_ERROR | JSON_BIGINT_AS_STRING);
            }
        } finally {
            gzclose($in);
        }
    }
}
