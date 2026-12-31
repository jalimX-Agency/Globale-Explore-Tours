<?php

namespace App\Services;

use App\Models\Document;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Storage;

/**
 * Où vivent les fichiers des clients : un stockage privé, hors de la base et du serveur. Chaque morceau est chiffré
 * ici (AES-256-GCM, clé de l'application) : même un stockage ouvert par erreur ne montrerait aucun passeport.
 */
final class DocumentStore
{
    /** Le site reçoit 4,5 Mo au plus par envoi : un fichier arrive et reste en morceaux. */
    public const PART_BYTES = 3 * 1024 * 1024;

    /** Sans stockage privé en production, on refuse : le disque du serveur s'efface à chaque mise à jour. */
    public static function ready(): bool
    {
        return config('filesystems.disks.documents.driver') === 's3' || ! app()->isProduction();
    }

    private static function disk(): Filesystem
    {
        return Storage::disk('documents');
    }

    public static function putPart(Document $d, int $part, string $bytes): void
    {
        $iv = random_bytes(12);
        $sealed = openssl_encrypt($bytes, 'aes-256-gcm', self::key(config('app.key')), OPENSSL_RAW_DATA, $iv, $tag, self::place($d, $part));
        self::disk()->put(self::place($d, $part), $iv.$tag.$sealed);
    }

    public static function part(Document $d, int $part): string
    {
        return self::open((string) self::disk()->get(self::place($d, $part)), self::place($d, $part), [config('app.key'), ...config('app.previous_keys', [])])
            ?? throw new \RuntimeException("Document {$d->id} illisible.");
    }

    /** Un morceau chiffré, où qu'il soit rangé ; null si aucune de ces clés ne l'ouvre. */
    public static function open(string $raw, string $place, array $appKeys): ?string
    {
        foreach ($appKeys as $key) {
            $bytes = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', self::key($key), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16), $place);
            if ($bytes !== false) {
                return $bytes;
            }
        }

        return null;
    }

    public static function delete(Document $d): void
    {
        for ($i = 0; $i < $d->parts; $i++) {
            self::disk()->delete(self::place($d, $i));
        }
    }

    private static function place(Document $d, int $part): string
    {
        return "{$d->path}/{$part}";
    }

    private static function key(string $appKey): string
    {
        $raw = str_starts_with($appKey, 'base64:') ? base64_decode(substr($appKey, 7)) : $appKey;

        return hash_hkdf('sha256', $raw, 32, 'documents');
    }
}
