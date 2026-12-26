<?php

namespace App\Services;

use App\Enums\TripFileStatus;
use App\Models\Contact;
use App\Models\Exchange;
use App\Models\Quote;
use App\Models\Setting;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Crypt;

/** Le compte sur lequel les clients paient : chiffré en base, avec les comptes d'avant pour savoir qui les a encore. */
final class BankAccount
{
    public const SETTING = 'compte_bancaire';

    private const LENGTHS = ['FR' => 27, 'BE' => 16, 'DE' => 22, 'ES' => 24, 'LU' => 20, 'NL' => 18, 'IT' => 27, 'PT' => 25, 'IE' => 22, 'LT' => 20, 'GB' => 22, 'CH' => 21, 'MA' => 28];

    private const LABELS = ['fr' => ['Titulaire', 'Banque', ' : '], 'en' => ['Account holder', 'Bank', ': '], 'es' => ['Titular', 'Banco', ': ']];

    /** @return array{iban: string, bic: ?string, holder: string, bank: ?string, updated_at: ?string, updated_by: ?int, history: list<array{iban: string, from: ?string}>}|null */
    public static function current(): ?array
    {
        if ($saved = Setting::read(self::SETTING)) {
            try {
                return json_decode(Crypt::decryptString($saved), true, flags: JSON_THROW_ON_ERROR);
            } catch (DecryptException|\JsonException $e) {
                // Illisible (clé de l'application changée) : mieux vaut aucun compte qu'un ancien.
                report($e);

                return null;
            }
        }
        // Avant la page Réglages, le compte se donnait dans les variables de Railway.
        if (blank(config('agency.iban'))) {
            return null;
        }
        $iban = self::clean(config('agency.iban'));

        return [
            'iban' => $iban, 'bic' => self::clean(config('agency.bic')) ?: null, 'holder' => config('agency.name'), 'bank' => null,
            'updated_at' => null, 'updated_by' => null, 'history' => [['iban' => $iban, 'from' => null]],
        ];
    }

    /** @param  array{iban: string, bic: ?string, holder: string, bank: ?string}  $data */
    public static function save(array $data, User $by): void
    {
        $history = self::current()['history'] ?? [];
        if ((collect($history)->last()['iban'] ?? null) !== $data['iban']) {
            $history[] = ['iban' => $data['iban'], 'from' => now()->toIso8601String()];
        }
        Setting::updateOrCreate(['key' => self::SETTING], ['value' => Crypt::encryptString(json_encode($data + [
            'updated_at' => now()->toIso8601String(), 'updated_by' => $by->id, 'history' => $history,
        ]))]);
    }

    public static function clean(?string $text): string
    {
        return strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string) $text));
    }

    /** « FR76 3000 6000… » */
    public static function spaced(string $iban): string
    {
        return trim(chunk_split($iban, 4, ' '));
    }

    /** Assez pour reconnaître un compte dans un journal ou un email, pas pour s'en servir. */
    public static function ending(?string $iban): ?string
    {
        return $iban ? substr($iban, -4) : null;
    }

    public static function validIban(string $iban): bool
    {
        if (! preg_match('/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/', $iban) || strlen($iban) !== (self::LENGTHS[substr($iban, 0, 2)] ?? strlen($iban))) {
            return false;
        }
        $rest = 0;
        foreach (str_split(substr($iban, 4).substr($iban, 0, 4)) as $c) {
            $rest = ctype_digit($c) ? ($rest * 10 + (int) $c) % 97 : ($rest * 100 + ord($c) - 55) % 97;
        }

        return $rest === 1;
    }

    /** Le compte tel qu'un client le lit dans un email ; null tant qu'il n'est pas renseigné. */
    public static function forClient(?array $a, string $language): ?string
    {
        if (! $a) {
            return null;
        }
        [$holder, $bank, $colon] = self::LABELS[$language];

        return implode("\n", array_filter([
            $holder.$colon.$a['holder'],
            'IBAN'.$colon.self::spaced($a['iban']),
            $a['bic'] ? 'BIC'.$colon.$a['bic'] : null,
            $a['bank'] ? $bank.$colon.$a['bank'] : null,
        ]));
    }

    /**
     * Les clients qui ont reçu un compte d'avant et doivent encore payer. `told_at` : depuis, ils ont reçu le compte actuel.
     *
     * @return Collection<int, array{contact_id: int, name: string, quote_id: ?int, trip_file_id: ?int, kind: string, amount_cents: int, date: ?string, told_at: ?string}>
     */
    public static function holdersOfOld(?int $contactId = null): Collection
    {
        $account = self::current();
        if (! $account || count($account['history']) < 2) {
            return collect();
        }

        $only = fn ($q) => $q->whereNull('archived_at')->when($contactId, fn ($w) => $w->whereKey($contactId));
        $trips = TripFile::query()->where('status', '!=', TripFileStatus::Cancelled)->whereColumn('paid_cents', '<', 'total_cents')
            ->whereHas('contact', $only)->with(['contact', 'quote'])->orderBy('departure_on')->get()
            ->map(fn (TripFile $f) => self::owes($f->contact, $f->paid_cents < $f->schedule()['deposit_cents']
                ? ['trip_file_id' => $f->id, 'kind' => 'deposit', 'amount_cents' => $f->schedule()['deposit_cents'] - $f->paid_cents]
                : ['trip_file_id' => $f->id, 'kind' => 'balance', 'amount_cents' => $f->balanceCents()]));
        $quotes = Quote::query()->pending()->latestVersion()->whereHas('travelRequest.contact', $only)->with('travelRequest.contact')->get()
            ->map(fn (Quote $q) => self::owes($q->travelRequest->contact, ['quote_id' => $q->id, 'kind' => 'quote', 'amount_cents' => $q->total_cents, 'date' => $q->sent_at?->toIso8601String()]));
        $debtors = $trips->concat($quotes)->unique('contact_id');
        $received = self::received($debtors->pluck('contact_id'), $account['history']);

        return $debtors->map(function (array $d) use ($received, $account) {
            $all = $received->get($d['contact_id'], collect())->sortBy('at')->values();
            $lastOld = $all->last(fn ($r) => $r['iban'] !== $account['iban']);
            if (! $lastOld) {
                return null;
            }
            $told = $all->first(fn ($r) => $r['iban'] === $account['iban'] && $r['at']->gte($lastOld['at']));

            return $d + ['told_at' => $told ? $told['at']->toIso8601String() : null];
        })->filter()->values();
    }

    private static function owes(Contact $c, array $what): array
    {
        return $what + ['contact_id' => $c->id, 'name' => Notices::name($c), 'quote_id' => null, 'trip_file_id' => null, 'date' => null];
    }

    /** Quel compte chaque client a reçu, et quand : sur un devis, ou écrit dans un message. */
    private static function received(Collection $contacts, array $history): Collection
    {
        $onQuotes = Quote::query()->whereNotNull('sent_at')->whereHas('travelRequest', fn ($r) => $r->whereIn('contact_id', $contacts))->with('travelRequest:id,contact_id')->get()
            ->map(fn (Quote $q) => ['contact_id' => $q->travelRequest->contact_id, 'at' => $q->sent_at, 'iban' => self::at($q->sent_at, $history)]);
        $inMessages = Exchange::query()->where('exchangeable_type', (new Contact)->getMorphClass())->whereIn('exchangeable_id', $contacts)->whereNotNull('template')->get()
            ->flatMap(function (Exchange $e) use ($history) {
                $text = self::clean($e->body);

                return collect($history)->pluck('iban')->unique()->filter(fn ($iban) => str_contains($text, $iban))
                    ->map(fn ($iban) => ['contact_id' => $e->exchangeable_id, 'at' => $e->occurred_at, 'iban' => $iban]);
            });

        return $onQuotes->toBase()->concat($inMessages)->whereNotNull('iban')->groupBy('contact_id');
    }

    /** Le compte en service ce jour-là. */
    private static function at(Carbon $day, array $history): ?string
    {
        return collect($history)->last(fn ($h) => $h['from'] === null || Carbon::parse($h['from'])->lte($day))['iban'] ?? null;
    }
}
