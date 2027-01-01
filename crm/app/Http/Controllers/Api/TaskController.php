<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Contact;
use App\Models\Task;
use App\Models\TripFile;
use App\Models\User;
use App\Services\Notices;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TaskController extends Controller
{
    private const WITH = ['taskable', 'owner:id,name', 'giver:id,name'];

    /** `$viewer` : une fiche reprise à un apporteur ne se lit plus dans sa tâche. */
    public static function payload(Task $t, User $viewer): array
    {
        $contact = $t->taskable instanceof TripFile ? $t->taskable->contact : ($t->taskable instanceof Contact ? $t->taskable : null);
        $seen = $contact && $viewer->can('view', $t->taskable);

        return [
            'id' => $t->id,
            'title' => $t->title,
            'due_at' => $t->due_at?->toIso8601String(),
            'status' => $t->status,
            'overdue_days' => $t->status === Task::TODO && $t->due_at?->isPast() ? (int) $t->due_at->diffInDays(now()) : 0, // RG10
            'owner_id' => $t->owner_id,
            'owner' => $t->owner?->name,
            'by' => $t->given_by && $t->given_by !== $t->owner_id ? $t->giver?->name : null,
            'contact' => $seen ? ['id' => $contact->id, 'name' => Notices::name($contact)] : null,
            'target' => $contact && ! $seen ? null : $t->link(),
            // Un rappel écrit par le CRM se fait ou s'annule là où il est né.
            'editable' => $t->origin === Task::TYPED,
            'deletable' => $t->origin === Task::TYPED && self::mayDelete($viewer, $t),
        ];
    }

    /** RG11 : chacun ne voit que ses tâches ; les administrateurs peuvent filtrer par personne, ou voir toute l'équipe (`all`). */
    public function index(Request $request)
    {
        $user = $request->user();
        $owner = $user->isAdmin() && $request->filled('owner_id') ? $request->query('owner_id') : $user->id;

        return Task::query()->when($owner !== 'all', fn ($q) => $q->where('owner_id', (int) $owner))
            ->where('status', $request->query('status') === Task::DONE ? Task::DONE : Task::TODO)
            ->with(self::WITH)->orderBy('due_at')->limit(200)->get()->map(fn ($t) => self::payload($t, $user))->values();
    }

    /** Les tâches écrites à la main pour ce client. */
    public static function of(Contact $c, User $viewer): Collection
    {
        return Task::query()->whereMorphedTo('taskable', $c)->where('status', Task::TODO)->where('origin', Task::TYPED)
            ->when(! $viewer->isAdmin(), fn ($q) => $q->where('owner_id', $viewer->id))
            ->with(self::WITH)->orderBy('due_at')->get()->map(fn ($t) => self::payload($t, $viewer))->values();
    }

    /** À qui une tâche peut se confier. */
    public static function team(): Collection
    {
        return User::query()->where('active', true)->orderBy('name')->get()->map(fn (User $u) => $u->only(['id', 'name']) + ['me' => $u->id === auth()->id()])->values();
    }

    public function store(Request $request)
    {
        $task = Task::create($this->fields($request));

        return response()->json(self::payload($task->load(self::WITH), $request->user()), 201);
    }

    public function update(Request $request, Task $task)
    {
        $this->mine($request, $task);
        abort_unless($task->origin === Task::TYPED, 422, 'Ce rappel a été écrit par le CRM : il se change là où il est né.');
        $task->update($this->fields($request, $task));

        return self::payload($task->fresh(self::WITH), $request->user());
    }

    /** Retirée des listes ; effacée pour de bon le lendemain, pour laisser le temps d'annuler. */
    public function destroy(Request $request, Task $task)
    {
        $this->mine($request, $task);
        abort_unless($task->origin === Task::TYPED && self::mayDelete($request->user(), $task), 403, 'Cette tâche vous a été demandée : marquez-la comme faite.');
        $task->update(['status' => Task::REMOVED]);

        return response()->noContent();
    }

    private static function mayDelete(User $user, Task $t): bool
    {
        return $user->isAdmin() || $t->given_by === null || $t->given_by === $user->id;
    }

    private function mine(Request $request, Task $task): void
    {
        abort_unless($task->owner_id === $request->user()->id || $request->user()->isAdmin(), 403);
    }

    private function fields(Request $request, ?Task $task = null): array
    {
        $user = $request->user();
        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'due_at' => ['nullable', 'date'],
            'owner_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('active', true)],
            'contact_id' => ['nullable', 'integer'],
        ], ['title.required' => 'Écrivez ce qu\'il y a à faire.', 'owner_id.exists' => 'Cette personne n\'a plus accès au CRM : choisissez quelqu\'un d\'autre.']);

        // Seul un administrateur confie une tâche à quelqu'un d'autre.
        $owner = $user->isAdmin() && isset($data['owner_id']) ? User::findOrFail($data['owner_id']) : ($task ? $task->owner ?? $user : $user);
        $contact = null;
        if (isset($data['contact_id'])) {
            $contact = Contact::query()->visibleTo($user)->whereNull('anonymized_at')->find($data['contact_id'])
                ?? throw ValidationException::withMessages(['contact_id' => 'Choisissez un client de la liste, ou laissez vide.']);
            if (! $owner->can('view', $contact)) {
                throw ValidationException::withMessages(['contact_id' => "{$owner->name} ne voit pas cette fiche. Confiez-lui d'abord ce client, ou laissez vide."]);
            }
        }
        $given = ! $task || $task->owner_id !== $owner->id
            ? ['given_by' => $owner->id === $user->id ? null : $user->id, 'given_at' => $owner->id === $user->id ? null : now()] : [];

        return $given + [
            'title' => trim($data['title']), 'due_at' => $data['due_at'] ?? null, 'owner_id' => $owner->id,
            'taskable_type' => $contact?->getMorphClass(), 'taskable_id' => $contact?->id,
        ];
    }

    public function complete(Request $request, Task $task)
    {
        return $this->setStatus($request, $task, Task::DONE);
    }

    /** Annuler un « Fait » ou un « Supprimer » cliqué par erreur. */
    public function reopen(Request $request, Task $task)
    {
        return $this->setStatus($request, $task, Task::TODO);
    }

    private function setStatus(Request $request, Task $task, string $status): array
    {
        $this->mine($request, $task);
        $task->update(['status' => $status]);

        return self::payload($task->load(self::WITH), $request->user());
    }
}
