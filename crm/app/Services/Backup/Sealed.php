<?php

namespace App\Services\Backup;

use RuntimeException;

/**
 * Le chiffrement des copies (AES-256-GCM), avec BACKUP_KEY. Le fichier se lit par blocs numérotés, le dernier marqué :
 * un bloc changé, déplacé ou manquant se voit.
 */
final class Sealed
{
    private const MAGIC = "GETSAV1\n";

    private const BLOCK = 1024 * 1024;

    public const MIN_KEY = 32;

    public static function ready(): bool
    {
        return strlen(self::secret()) >= self::MIN_KEY;
    }

    /** Une clé recopiée d'un papier garde le même sens avec des espaces autour. */
    private static function secret(): string
    {
        return trim((string) config('backups.key'));
    }

    public static function isKey(string $typed): bool
    {
        return self::ready() && hash_equals(self::secret(), trim($typed));
    }

    /** De quoi reconnaître la clé d'une copie, sans rien en dire. */
    public static function print(): string
    {
        return substr(hash_hmac('sha256', 'empreinte', self::secret()), 0, 16);
    }

    private static function key(string $salt): string
    {
        self::ready() || throw new RuntimeException('BACKUP_KEY manque ou est trop courte.');

        return hash_hkdf('sha256', self::secret(), 32, 'sauvegarde', $salt);
    }

    public static function file(string $from, string $to): void
    {
        $in = fopen($from, 'rb');
        $out = fopen($to, 'wb');
        try {
            $salt = random_bytes(16);
            $key = self::key($salt);
            fwrite($out, self::MAGIC.$salt);
            $next = (string) stream_get_contents($in, self::BLOCK);
            for ($i = 0; ; $i++) {
                $block = $next;
                $next = (string) stream_get_contents($in, self::BLOCK);
                $last = $next === '';
                $sealed = openssl_encrypt($block, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, self::nonce($i), $tag, $last ? 'fin' : 'suite');
                $bytes = pack('N', strlen($sealed)).$tag.$sealed;
                fwrite($out, $bytes) === strlen($bytes) || throw new RuntimeException('Écriture impossible.');
                if ($last) {
                    return;
                }
            }
        } finally {
            fclose($in);
            fclose($out);
        }
    }

    public static function openFile(string $from, string $to): void
    {
        $in = fopen($from, 'rb');
        $out = fopen($to, 'wb');
        try {
            fread($in, strlen(self::MAGIC)) === self::MAGIC || throw new RuntimeException('Ce fichier n\'est pas une sauvegarde du CRM.');
            $key = self::key((string) fread($in, 16));
            for ($i = 0; ; $i++) {
                $head = (string) stream_get_contents($in, 20);
                strlen($head) === 20 || throw new RuntimeException('Sauvegarde incomplète.');
                $sealed = (string) stream_get_contents($in, unpack('N', $head)[1]);
                $last = ftell($in) >= fstat($in)['size'];
                $block = openssl_decrypt($sealed, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, self::nonce($i), substr($head, 4), $last ? 'fin' : 'suite');
                $block !== false || throw new RuntimeException('Sauvegarde illisible : mauvaise clé, ou fichier abîmé.');
                fwrite($out, $block);
                if ($last) {
                    return;
                }
            }
        } finally {
            fclose($in);
            fclose($out);
        }
    }

    public static function text(string $plain): string
    {
        $salt = random_bytes(16);

        $sealed = openssl_encrypt($plain, 'aes-256-gcm', self::key($salt), OPENSSL_RAW_DATA, self::nonce(0), $tag, 'fiche');

        return $salt.$sealed.$tag;
    }

    public static function openText(string $raw): string
    {
        $plain = openssl_decrypt(substr($raw, 16, -16), 'aes-256-gcm', self::key(substr($raw, 0, 16)), OPENSSL_RAW_DATA, self::nonce(0), substr($raw, -16), 'fiche');

        return $plain !== false ? $plain : throw new RuntimeException('Fiche de sauvegarde illisible.');
    }

    /** Unique sans hasard : chaque fichier a sa propre clé, tirée de son sel. */
    private static function nonce(int $i): string
    {
        return str_pad(pack('J', $i), 12, "\0", STR_PAD_LEFT);
    }
}
