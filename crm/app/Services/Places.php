<?php

namespace App\Services;

use App\Models\Contact;

/** Range un texte libre (« Maroc, désert et Marrakech ») par pays : « Maroc », ou « Égypte, Jordanie » quand il y en a plusieurs. */
final class Places
{
    public const UNKNOWN = 'Autres';

    /** Aussi le nom d'un lieu d'un autre pays : ne comptent que si rien d'autre n'est reconnu. */
    private const AMBIGUOUS = ['grenade', 'granada', 'grenada', 'antigua', 'dominique', 'dominica', 'porto', 'rio', 'paris'];

    /** @var array<string, string>|null nom => pays, les plus longs d'abord : « guinee equatoriale » avant « guinee » */
    private static ?array $names = null;

    /** @var array<string, string|null> ce qui vient d'être cherché : un rapport repose la même question des milliers de fois */
    private static array $known = [];

    /** Le pays, « Autres » si aucun n'est reconnu, null si rien n'est écrit. */
    public static function country(?string $text): ?string
    {
        $text = (string) $text;
        if (! array_key_exists($text, self::$known)) {
            self::$known = count(self::$known) < 2000 ? self::$known : [];
            self::$known[$text] = self::read($text);
        }

        return self::$known[$text];
    }

    private static function read(string $text): ?string
    {
        $words = trim(preg_replace('/[^a-z0-9]+/', ' ', Contact::searchable($text)));
        if ($words === '') {
            return blank($text) ? null : self::UNKNOWN;
        }
        $left = " $words ";
        $sure = $maybe = [];
        foreach (self::names() as $name => $country) {
            if (str_contains($left, " $name ")) {
                in_array($name, self::AMBIGUOUS, true) ? $maybe[] = $country : $sure[] = $country;
                $left = str_replace(" $name ", ' | ', $left);
            }
        }
        $found = array_unique($sure ?: $maybe);
        usort($found, fn ($a, $b) => Contact::searchable($a) <=> Contact::searchable($b));

        return $found ? implode(', ', $found) : self::UNKNOWN;
    }

    private static function names(): array
    {
        if (self::$names === null) {
            self::$names = [];
            foreach (require resource_path('places.php') as $country => $names) {
                foreach ($names as $name) {
                    self::$names[$name] = $country;
                }
            }
            uksort(self::$names, fn ($a, $b) => strlen($b) <=> strlen($a));
        }

        return self::$names;
    }
}
