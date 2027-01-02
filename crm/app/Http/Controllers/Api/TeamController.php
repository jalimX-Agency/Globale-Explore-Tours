<?php

namespace App\Http\Controllers\Api;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\User;
use App\Services\Access;
use App\Services\TwoFactor;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Qui peut entrer dans le CRM. Réservé aux administrateurs ; personne n'agit ici sur son propre accès. */
class TeamController extends Controller
{
    public function index(Request $request)
    {
        self::adminOnly($request);

        return ['data' => User::query()->with('apporteur')->orderByRaw("case role when 'direction' then 0 when 'tech_admin' then 1 else 2 end")->orderBy('name')->get()
            ->map(fn (User $u) => self::card($u, $request->user()))];
    }

    public function store(Request $request)
    {
        self::adminOnly($request);
        $data = $this->fields($request, null, ['commission_rate_bp' => ['required_if:role,apporteur', 'nullable', 'integer', 'min:0', 'max:5000']]);
        if ($data['role'] === Role::Apporteur->value) {
            if ($a = Apporteur::query()->where('email', $data['email'])->first()) {
                self::refuse("{$a->name} est déjà dans vos apporteurs, sans accès au CRM. Donnez-lui un accès depuis sa fiche.");
            }
        } else {
            TwoFactor::confirmPassword($request->user(), $request->input('password'));
        }

        return DB::transaction(function () use ($data, $request) {
            if ($data['role'] === Role::Apporteur->value) {
                $a = Apporteur::create(['name' => $data['name'], 'email' => $data['email'], 'commission_rate_bp' => $data['commission_rate_bp'], 'started_on' => today()]);
                ActivityLog::record('apporteur.created', $a, null, ['name' => $a->name, 'commission_rate_bp' => $a->commission_rate_bp]);
                $invite = ApporteurController::invite($a);
                $user = $a->user;
            } else {
                $user = User::create(['name' => $data['name'], 'email' => $data['email'], 'role' => $data['role'], 'password' => Str::random(40), 'active' => true]);
                ActivityLog::record('user.created', $user, null, $user->only(['name', 'email']) + ['role' => $data['role']]);
                $invite = Access::link($user);
            }

            return response()->json(['invite' => $invite, 'person' => self::card($user, $request->user())], 201);
        });
    }

    /** Le nom, l'email et le rôle d'un administrateur. Un apporteur se modifie sur sa fiche. */
    public function update(Request $request, User $user)
    {
        self::other($request, $user);
        abort_if($user->role === Role::Apporteur, 422, 'Un apporteur se modifie sur sa fiche.');
        $data = $this->fields($request, $user);
        abort_if($data['role'] === Role::Apporteur->value, 422, 'Ajoutez plutôt cette personne comme apporteur.');
        $before = $user->only(['name', 'email']) + ['role' => $user->role->value];
        $sensitive = $before['email'] !== $data['email'] || $before['role'] !== $data['role'];
        if ($sensitive) {
            TwoFactor::confirmPassword($request->user(), $request->input('password'));
        }

        return DB::transaction(function () use ($request, $user, $data, $before, $sensitive) {
            // Un lien parti vers l'ancienne adresse ne doit plus ouvrir le compte.
            $user->forceFill(['name' => $data['name'], 'email' => $data['email'], 'role' => $data['role']]
                + ($before['email'] !== $data['email'] ? ['access_token' => null, 'access_expires_at' => null] : []))->save();
            if ($sensitive) {
                TwoFactor::signOut($user); // sa session porte encore l'ancien email et l'ancien rôle
            }
            ActivityLog::record('user.updated', $user, $before, $data);

            // Jamais entré : rien à annoncer, mais la nouvelle adresse a besoin de son invitation.
            $new = $user->last_login_at === null;
            $invite = $new && $user->active && $before['email'] !== $data['email'] ? Access::link($user) : null;

            return ['person' => self::card($user, $request->user()), 'invite' => $invite, 'told' => $sensitive && ! $new ? ['to' => array_values(array_unique([$before['email'], $data['email']])),
                'name' => $user->name, 'by' => $request->user()->name, 'email' => $before['email'] !== $data['email'], 'role' => $before['role'] !== $data['role']] : null];
        });
    }

    /** L'invitation, ou un lien pour un mot de passe oublié. */
    public function link(Request $request, User $user)
    {
        self::other($request, $user);
        abort_unless($user->active, 422, 'Rétablissez d\'abord son accès.');
        ActivityLog::record('user.invited', $user);

        return ['invite' => Access::link($user)];
    }

    /** Téléphone perdu, et plus de codes de secours. */
    public function reset(Request $request, User $user)
    {
        self::other($request, $user);
        TwoFactor::confirmPassword($request->user(), $request->input('password'));
        DB::transaction(function () use ($user) {
            TwoFactor::reset($user);
            ActivityLog::record('user.two_factor_reset', $user);
        });

        return ['person' => self::card($user, $request->user()), 'told' => ['to' => [$user->email], 'name' => $user->name, 'by' => $request->user()->name, 'reset' => true]];
    }

    /** Ses visites guidées recommencent, comme au premier jour : après un essai sur son compte, par exemple. */
    public function tours(Request $request, User $user)
    {
        self::other($request, $user);
        $user->forceFill(['tours' => null])->save();

        return ['person' => self::card($user, $request->user())];
    }

    public function signOut(Request $request)
    {
        foreach ($people = $this->chosen($request) as $u) {
            TwoFactor::signOut($u);
            ActivityLog::record('user.signed_out', $u);
        }

        return ['done' => $people->count()];
    }

    /**
     * Couper ou rétablir. En coupant, `to` reçoit ce qui n'est pas fini ; la réponse dit quoi, et renvoyée
     * telle quelle avec `moved` elle permet de défaire.
     */
    public function activate(Request $request)
    {
        $data = $request->validate([
            'active' => ['required', 'boolean'],
            'to' => ['nullable', 'integer', Rule::exists('users', 'id')->where('active', true)->whereNot('role', Role::Apporteur->value)],
            'moved' => ['nullable', 'array'],
            'moved.*.*' => ['array'],
            'moved.*.*.*' => ['integer'],
        ], ['to.exists' => 'Cette personne ne peut pas recevoir ces dossiers.']);
        $people = $this->chosen($request);
        $to = filled($data['to'] ?? null) ? User::find($data['to']) : null;
        if (! $data['active'] && $to && $people->contains($to)) {
            self::refuse('Choisissez une personne qui garde son accès.', 'to');
        }

        return DB::transaction(function () use ($people, $data, $to) {
            $moved = [];
            foreach ($people as $u) {
                if ($u->active !== $data['active']) {
                    Access::set($u, $data['active']);
                    ActivityLog::record($data['active'] ? 'user.enabled' : 'user.disabled', $u, null, $to ? ['to' => $to->id] : null);
                }
                if ($to && ! $data['active']) {
                    $moved[$u->id] = Access::handOver($u, $to);
                } elseif ($to && isset($data['moved'][$u->id])) {
                    Access::giveBack($u, $to, $data['moved'][$u->id]);
                }
            }

            return ['done' => $people->count(), 'moved' => (object) $moved];
        });
    }

    /** @return Collection<int, User> */
    private function chosen(Request $request): Collection
    {
        self::adminOnly($request);
        $ids = $request->validate(['ids' => ['required', 'array', 'min:1', 'max:100'], 'ids.*' => ['integer']])['ids'];
        abort_if(in_array($request->user()->id, array_map('intval', $ids), true), 422, 'Votre propre accès ne se change pas ici.');

        return User::query()->whereKey($ids)->with('apporteur')->get();
    }

    private function fields(Request $request, ?User $user, array $more = []): array
    {
        $data = $request->validate($more + [
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:254'],
            'role' => ['required', Rule::enum(Role::class)],
        ], ['name.required' => 'Écrivez son nom.', 'email.required' => 'Écrivez son email.', 'email.email' => 'Cette adresse semble incomplète.',
            'commission_rate_bp.required_if' => 'Le taux va de 0 à 50 %.', 'commission_rate_bp.max' => 'Le taux va de 0 à 50 %.']);
        $data['name'] = trim($data['name']);
        $data['email'] = mb_strtolower(trim($data['email']));
        if ($same = User::query()->where('email', $data['email'])->when($user, fn ($q) => $q->whereKeyNot($user->id))->first()) {
            self::refuse($same->active ? "{$same->name} a déjà un accès avec cet email." : "{$same->name} a déjà un compte, avec l'accès coupé. Rétablissez-le depuis la liste.");
        }

        return $data;
    }

    private static function card(User $u, User $me): array
    {
        return $u->only(['id', 'name', 'email', 'active']) + [
            'role' => $u->role->value,
            'me' => $u->is($me),
            'apporteur_id' => $u->apporteur?->id,
            'access' => $u->accessState(),
            'last_login_at' => $u->last_login_at?->toIso8601String(),
            'two_factor' => $u->two_factor_at !== null,
            'by_email' => $u->codeByEmail(),
            'due_at' => $u->two_factor_due_at?->toIso8601String(),
            'work' => $u->active ? Access::workload($u) : null,
        ];
    }

    private static function adminOnly(Request $request): void
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');
    }

    private static function other(Request $request, User $user): void
    {
        self::adminOnly($request);
        abort_if($user->is($request->user()), 422, 'Votre propre accès ne se change pas ici.');
    }

    private static function refuse(string $why, string $field = 'email'): never
    {
        throw ValidationException::withMessages([$field => $why]);
    }
}
