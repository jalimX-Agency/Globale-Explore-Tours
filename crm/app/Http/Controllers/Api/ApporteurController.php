<?php

namespace App\Http\Controllers\Api;

use App\Enums\QuoteStatus;
use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\CommissionPayout;
use App\Models\Contact;
use App\Models\Exchange;
use App\Models\Quote;
use App\Models\TripFile;
use App\Models\User;
use App\Services\Commissions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Les apporteurs, leur accès et leurs commissions : réservé aux administrateurs, sauf mine(). */
class ApporteurController extends Controller
{
    private function adminsOnly(Request $request): void
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');
    }

    /** « Mes commissions » : chacun ne voit que les siennes (RG24). */
    public function mine(Request $request)
    {
        $a = $request->user()->apporteur;
        abort_if($a === null, 404);

        return self::money($a);
    }

    public function index(Request $request)
    {
        $this->adminsOnly($request);
        $contacts = Contact::query()->whereNull('archived_at')->whereNotNull('apporteur_id')
            ->selectRaw('apporteur_id, count(*) as n')->groupBy('apporteur_id')->pluck('n', 'apporteur_id');

        return ['data' => Apporteur::query()->with('user')->orderByDesc('active')->orderBy('name')->get()
            ->map(fn (Apporteur $a) => self::card($a) + Commissions::totals($a, $lines = Commissions::of($a)) + [
                'due' => $lines['due'],
                'clients' => (int) ($contacts[$a->id] ?? 0),
                'quotes_sent' => self::quotes($a)->where('status', '!=', QuoteStatus::Draft)->count(),
                'quotes_accepted' => self::quotes($a)->where('status', QuoteStatus::Accepted)->count(),
            ])];
    }

    public function show(Request $request, Apporteur $apporteur)
    {
        $this->adminsOnly($request);

        return self::detail($apporteur);
    }

    public function store(Request $request)
    {
        $this->adminsOnly($request);
        $data = $this->fields($request);

        return DB::transaction(function () use ($data) {
            $a = Apporteur::create($data['own'] + ['started_on' => today()]);
            ActivityLog::record('apporteur.created', $a, null, ['name' => $a->name, 'commission_rate_bp' => $a->commission_rate_bp]);

            return response()->json(['invite' => $data['access'] ? self::invite($a) : null] + self::detail($a), 201);
        });
    }

    public function update(Request $request, Apporteur $apporteur)
    {
        $this->adminsOnly($request);
        $data = $this->fields($request, $apporteur);

        return DB::transaction(function () use ($data, $apporteur) {
            $before = $apporteur->only(array_keys($data['own']));
            $apporteur->update($data['own']);
            if ($user = $apporteur->user) {
                // Un lien parti vers l'ancienne adresse ne doit plus ouvrir le compte.
                $moved = $user->email !== $apporteur->email;
                $user->forceFill(['name' => $apporteur->name, 'email' => $apporteur->email] + ($moved ? ['access_token' => null, 'access_expires_at' => null] : []))->save();
            }
            ActivityLog::record('apporteur.updated', $apporteur, $before, $data['own']);

            return ['invite' => $data['access'] ? self::invite($apporteur) : null] + self::detail($apporteur);
        });
    }

    /** Un lien pour choisir son mot de passe : la première fois, ou quand il est oublié. */
    public function access(Request $request, Apporteur $apporteur)
    {
        $this->adminsOnly($request);
        if (! $apporteur->active) {
            return response()->json(['message' => 'Réactivez d\'abord cette personne.'], 422);
        }
        if (blank($apporteur->email)) {
            return response()->json(['message' => 'Ajoutez d\'abord son email.'], 422);
        }

        // L'invitation d'abord : detail() relit le compte qu'elle vient de créer.
        return DB::transaction(fn () => ['invite' => self::invite($apporteur)] + self::detail($apporteur));
    }

    /** Couper ou rétablir l'accès. Ses clients et ce qui lui est dû ne bougent pas. */
    public function activate(Request $request)
    {
        $this->adminsOnly($request);
        $data = $request->validate(['ids' => ['required', 'array', 'min:1', 'max:200'], 'ids.*' => ['integer'], 'active' => ['required', 'boolean']]);

        return ['done' => DB::transaction(function () use ($data) {
            $rows = Apporteur::query()->whereKey($data['ids'])->where('active', ! $data['active'])->with('user')->get();
            foreach ($rows as $a) {
                $a->update(['active' => $data['active']]);
                $a->user?->forceFill(['active' => $data['active'], 'access_token' => null, 'access_expires_at' => null])->save();
                if (! $data['active']) {
                    $a->user?->tokens()->delete();
                }
                ActivityLog::record($data['active'] ? 'apporteur.enabled' : 'apporteur.disabled', $a);
            }

            return $rows->count();
        })];
    }

    public function pay(Request $request, Apporteur $apporteur)
    {
        $this->adminsOnly($request);
        $data = $request->validate([
            'trip_ids' => ['required', 'array', 'min:1', 'max:500'],
            'trip_ids.*' => ['integer', 'distinct'],
            'expected_cents' => ['required', 'integer'],
            'paid_on' => ['required', 'date', 'before_or_equal:today'],
            'method' => ['required', Rule::in(CommissionPayout::METHODS)],
            'invoice_number' => ['nullable', 'string', 'max:60'],
        ], ['paid_on.before_or_equal' => 'La date du versement est dans le futur.']);

        try {
            $payout = Commissions::pay($apporteur, array_map('intval', $data['trip_ids']), (int) $data['expected_cents'],
                ['paid_on' => $data['paid_on'], 'method' => $data['method'], 'invoice_number' => $data['invoice_number'] ?? null]);
        } catch (\DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
        ActivityLog::record('commission.paid', $payout, null, $payout->only(['apporteur_id', 'amount_cents']) + ['paid_on' => $payout->paid_on->toDateString()]);

        return response()->json(self::detail($apporteur) + ['payout' => self::payout($payout)], 201);
    }

    /** Un versement noté par erreur : ses voyages redeviennent à verser. */
    public function unpay(Request $request, Apporteur $apporteur, CommissionPayout $payout)
    {
        $this->adminsOnly($request);
        abort_unless($payout->apporteur_id === $apporteur->id, 404);
        DB::transaction(function () use ($payout) {
            ActivityLog::record('commission.unpaid', $payout, $payout->only(['apporteur_id', 'amount_cents', 'method', 'invoice_number'])
                + ['paid_on' => $payout->paid_on->toDateString(), 'trips' => $payout->lines()->pluck('amount_cents', 'trip_file_id')->all()]);
            $payout->delete();
        });

        return self::detail($apporteur);
    }

    /** @return array{own: array, access: bool} */
    private function fields(Request $request, ?Apporteur $a = null): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:254'],
            'phone' => ['nullable', 'string', 'max:40'],
            'commission_rate_bp' => ['required', 'integer', 'min:0', 'max:5000'],
            'access' => ['nullable', 'boolean'],
        ], ['name.required' => 'Écrivez son nom.', 'email.email' => 'Cette adresse semble incomplète.', 'commission_rate_bp.max' => 'Le taux va de 0 à 50 %.']);
        $email = filled($data['email'] ?? null) ? mb_strtolower(trim($data['email'])) : null;
        $access = (bool) ($data['access'] ?? false);
        $no = fn (string $why) => throw ValidationException::withMessages(['email' => $why]);

        if ($email === null && ($access || $a?->user_id)) {
            $no($access ? 'Pour donner un accès, il faut son email.' : 'Cette personne se connecte avec son email : gardez-en un.');
        }
        if ($access && $a && ! $a->active) {
            $no('Réactivez d\'abord cette personne.');
        }
        if ($email !== null && (Apporteur::query()->where('email', $email)->when($a, fn ($q) => $q->whereKeyNot($a->id))->exists()
            || User::query()->where('email', $email)->when($a?->user_id, fn ($q, $id) => $q->whereKeyNot($id))->exists())) {
            $no('Cet email est déjà utilisé par une autre personne de l\'équipe.');
        }

        return ['own' => ['name' => trim($data['name']), 'email' => $email, 'phone' => $data['phone'] ?? null, 'commission_rate_bp' => (int) $data['commission_rate_bp']], 'access' => $access];
    }

    /** Le lien ne sort d'ici qu'une fois, pour l'email ; la base n'en garde que l'empreinte. */
    private static function invite(Apporteur $a): array
    {
        $user = $a->user ?? User::create(['name' => $a->name, 'email' => $a->email, 'password' => Str::random(40), 'role' => Role::Apporteur, 'active' => true]);
        if ($a->user_id !== $user->id) {
            $a->update(['user_id' => $user->id]);
        }
        $a->setRelation('user', $user);
        $token = Str::random(48);
        $user->forceFill(['access_token' => hash('sha256', $token), 'access_expires_at' => now()->addDays(User::ACCESS_DAYS)])->save();
        ActivityLog::record('apporteur.invited', $a);

        return ['email' => $user->email, 'name' => $user->name, 'token' => $token, 'first' => $user->last_login_at === null];
    }

    private static function quotes(Apporteur $a)
    {
        return Quote::query()->latestVersion()->whereHas('travelRequest', fn ($r) => $r->where('apporteur_id', $a->id)->live());
    }

    private static function card(Apporteur $a): array
    {
        return $a->only(['id', 'name', 'email', 'phone', 'commission_rate_bp', 'active']) + [
            'access' => $a->user?->accessState() ?? 'none',
            'last_login_at' => $a->user?->last_login_at?->toIso8601String(),
        ];
    }

    private static function money(Apporteur $a): array
    {
        $lines = Commissions::of($a);

        return Commissions::totals($a, $lines) + $lines + [
            'payouts' => CommissionPayout::query()->where('apporteur_id', $a->id)->with('lines.tripFile.contact')->latest('paid_on')->latest('id')->get()->map(fn ($p) => self::payout($p))->values(),
        ];
    }

    private static function payout(CommissionPayout $p): array
    {
        return $p->only(['id', 'method', 'invoice_number', 'amount_cents']) + [
            'paid_on' => $p->paid_on->toDateString(),
            'trips' => $p->lines->map(fn ($l) => ['client' => $l->tripFile->contact->fullName(), 'destination' => $l->tripFile->circuit, 'amount_cents' => $l->amount_cents])->values(),
        ];
    }

    private static function detail(Apporteur $a): array
    {
        $a->load('user');

        return self::card($a) + self::money($a) + ['activity' => [
            'clients' => Contact::query()->whereNull('archived_at')->where('apporteur_id', $a->id)->count(),
            'quotes' => self::quotes($a)->count(),
            'trips' => TripFile::query()->where('apporteur_id', $a->id)->count(),
            'emails' => $a->user_id ? Exchange::query()->where('user_id', $a->user_id)->whereNotNull('template')->count() : 0,
        ]];
    }
}
