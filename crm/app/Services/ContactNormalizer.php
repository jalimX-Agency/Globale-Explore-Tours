<?php

namespace App\Services;

final class ContactNormalizer
{
    public static function email(?string $email): ?string
    {
        $email = $email === null ? '' : mb_strtolower(trim($email));

        return $email === '' ? null : $email;
    }

    /** Format international approximatif ; la France (+33) est le défaut pour un 0 initial. */
    public static function phone(?string $phone): ?string
    {
        if ($phone === null) {
            return null;
        }
        $plus = str_starts_with(trim($phone), '+');
        $digits = preg_replace('/\D+/', '', $phone) ?? '';
        if ($digits === '') {
            return null;
        }
        if (! $plus && str_starts_with($digits, '00')) {
            return '+'.substr($digits, 2);
        }
        if ($plus) {
            return '+'.$digits;
        }
        if (str_starts_with($digits, '0') && strlen($digits) === 10) {
            return '+33'.substr($digits, 1);
        }

        return '+'.$digits;
    }
}
