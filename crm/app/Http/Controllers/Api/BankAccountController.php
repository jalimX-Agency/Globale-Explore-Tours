<?php

namespace App\Http\Controllers\Api;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\Exchange;
use App\Models\User;
use App\Services\BankAccount;
use App\Services\EmailTemplates;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;

/** Le compte bancaire de l'agence. Le changer détourne les paiements : mot de passe demandé, journal, email à la direction. */
class BankAccountController extends Controller
{
    private const TRIES = 5;

    private const WAIT = 900;

    public function show(Request $request)
    {
        self::adminOnly($request);

        return self::payload();
    }

    public function update(Request $request)
    {
        self::adminOnly($request);
        $request->merge(['iban' => BankAccount::clean($request->input('iban')), 'bic' => BankAccount::clean($request->input('bic')) ?: null]);
        $data = $request->validate([
            'iban' => ['required', fn ($_, $value, $fail) => BankAccount::validIban($value) ?: $fail('Cet IBAN est faux : comparez-le avec votre RIB.')],
            'bic' => ['nullable', 'regex:/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/'],
            'holder' => ['required', 'string', 'max:100'],
            'bank' => ['nullable', 'string', 'max:100'],
            'password' => ['required', 'string'],
        ], [
            'iban.required' => 'Collez l\'IBAN de votre RIB.',
            'bic.regex' => 'Un BIC compte 8 ou 11 caractères, par exemple AGRIFRPP.',
            'holder.required' => 'Indiquez le nom écrit sur le RIB.',
            'password.required' => 'Tapez votre mot de passe pour confirmer.',
        ]);

        $user = $request->user();
        $tries = 'bank-account:'.$user->id;
        if (RateLimiter::tooManyAttempts($tries, self::TRIES)) {
            return response()->json(['message' => 'Trop d\'essais. Réessayez dans '.max(1, (int) ceil(RateLimiter::availableIn($tries) / 60)).' min.'], 429);
        }
        if (! Hash::check($data['password'], $user->password)) {
            RateLimiter::hit($tries, self::WAIT);

            return response()->json(['message' => 'Le mot de passe est incorrect.', 'errors' => ['password' => ['Le mot de passe est incorrect.']]], 422);
        }
        RateLimiter::clear($tries);

        $new = ['iban' => $data['iban'], 'bic' => $data['bic'] ?? null, 'holder' => trim($data['holder']), 'bank' => $data['bank'] ?? null];
        $old = BankAccount::current();
        $changed = $old === null || array_intersect_key($old, $new) != $new;
        if ($changed) {
            DB::transaction(function () use ($new, $old, $user) {
                BankAccount::save($new, $user);
                $noted = fn (?array $a) => $a ? ['iban' => '…'.BankAccount::ending($a['iban'])] + array_intersect_key($a, array_flip(['bic', 'holder', 'bank'])) : null;
                ActivityLog::record('bank_account.updated', null, $noted($old), $noted($new));
            });
        }

        return self::payload() + ['alert' => $changed ? [
            'to' => User::query()->where('active', true)->where('role', Role::Direction)->pluck('email'),
            'by' => $user->name, 'old' => BankAccount::ending($old['iban'] ?? null), 'new' => BankAccount::ending($new['iban']),
        ] : null];
    }

    /** Prévenu de vive voix ou autrement : c'est noté sur sa fiche. */
    public function told(Request $request, Contact $contact)
    {
        self::adminOnly($request);
        if (BankAccount::holdersOfOld($contact->id)->contains('told_at', null)) {
            Exchange::create([
                'channel' => 'note', 'template' => 'compte', 'subject' => 'Prévenu : '.mb_strtolower(EmailTemplates::ALL['compte'][0]),
                'body' => BankAccount::forClient(BankAccount::current(), 'fr'), 'occurred_at' => now(), 'user_id' => $request->user()->id,
                'exchangeable_type' => $contact->getMorphClass(), 'exchangeable_id' => $contact->id,
            ]);
            $contact->forceFill(['last_activity_at' => now()])->save();
        }

        return self::payload();
    }

    private static function payload(): array
    {
        $a = BankAccount::current();

        return [
            'account' => $a ? [
                'iban' => $a['iban'], 'bic' => $a['bic'], 'holder' => $a['holder'], 'bank' => $a['bank'], 'updated_at' => $a['updated_at'],
                'updated_by' => $a['updated_by'] ? User::query()->whereKey($a['updated_by'])->value('name') : null,
            ] : null,
            'default_holder' => config('agency.name'),
            'holders_of_old' => BankAccount::holdersOfOld(),
            'templates_without' => EmailTemplates::withoutAccount(),
        ];
    }

    private static function adminOnly(Request $request): void
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');
    }
}
