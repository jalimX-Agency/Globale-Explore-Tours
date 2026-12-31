<?php

namespace App\Services\Backup;

use App\Models\Backup;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/** Une copie en un seul fichier .tar, tel que rangé : données chiffrées, puis documents chiffrés. */
final class Archive
{
    private const DATA = 'donnees.data';

    /** @param callable(string): void $out */
    public static function send(Backup $b, callable $out): void
    {
        $disk = Storage::disk('backups');
        $files = [self::DATA => $b->dataPath(), 'fiche.meta' => $b->metaPath()];
        foreach ($b->documents as [$path, $parts]) {
            for ($p = 0; $p < $parts; $p++) {
                $files[Backup::filePath($path, $p)] = Backup::filePath($path, $p);
            }
        }
        foreach ($files as $name => $path) {
            $size = $disk->size($path);
            $out(self::head($name, $size, $b->taken_at->getTimestamp()));
            $in = $disk->readStream($path);
            while (! feof($in)) {
                $out((string) fread($in, 65536));
            }
            fclose($in);
            $out(str_repeat("\0", (512 - $size % 512) % 512));
        }
        $out(str_repeat("\0", 1024));
    }

    private static function head(string $name, int $size, int $time): string
    {
        $h = str_pad($name, 100, "\0")."0000600\0".str_repeat("0000000\0", 2).sprintf("%011o\0%011o\0", $size, $time).str_repeat(' ', 8).'0'
            .str_repeat("\0", 100)."ustar\0".'00';
        $h = str_pad($h, 512, "\0");

        return substr_replace($h, sprintf("%06o\0 ", array_sum(unpack('C*', $h))), 148, 8);
    }

    /** @return array<string, array{int, int}> nom => [début, taille] */
    public static function index(string $tar): array
    {
        $in = fopen($tar, 'rb');
        $files = [];
        while (strlen($h = (string) fread($in, 512)) === 512 && $h[0] !== "\0") {
            $size = octdec(trim(substr($h, 124, 12), "\0 "));
            $files[rtrim(substr($h, 0, 100), "\0")] = [ftell($in), $size];
            fseek($in, $size + (512 - $size % 512) % 512, SEEK_CUR);
        }
        fclose($in);

        return isset($files[self::DATA], $files['fiche.meta']) ? $files : throw new RuntimeException('Ce fichier n\'est pas une sauvegarde du CRM.');
    }

    public static function read(string $tar, array $at): string
    {
        $in = fopen($tar, 'rb');
        $bytes = (string) stream_get_contents($in, $at[1], $at[0]);
        fclose($in);

        return strlen($bytes) === $at[1] ? $bytes : throw new RuntimeException('Sauvegarde incomplète.');
    }
}
