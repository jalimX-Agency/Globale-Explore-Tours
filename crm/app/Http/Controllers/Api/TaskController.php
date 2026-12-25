<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Task;
use Illuminate\Http\Request;

class TaskController extends Controller
{
    private static function payload(Task $t): array
    {
        return [
            'id' => $t->id,
            'title' => $t->title,
            'due_at' => $t->due_at?->toIso8601String(),
            'status' => $t->status,
            'overdue_days' => $t->status === 'a_faire' && $t->due_at?->isPast() ? (int) $t->due_at->diffInDays(now()) : 0, // RG10
            'owner_id' => $t->owner_id,
            'target' => $t->link(),
        ];
    }

    /** RG11 : chacun ne voit que ses tâches ; les administrateurs peuvent filtrer par personne. */
    public function index(Request $request)
    {
        $user = $request->user();
        $owner = $user->isAdmin() && $request->filled('owner_id') ? (int) $request->query('owner_id') : $user->id;

        return Task::query()->where('owner_id', $owner)->where('status', $request->query('status', 'a_faire'))
            ->with('taskable')->orderBy('due_at')->limit(200)->get()->map(fn ($t) => self::payload($t))->values();
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'due_at' => ['nullable', 'date'],
            'taskable_type' => ['nullable', 'in:contact,request'],
            'taskable_id' => ['nullable', 'integer'],
        ]);

        $task = Task::create([
            'title' => $data['title'],
            'due_at' => $data['due_at'] ?? null,
            'owner_id' => $request->user()->id,
        ]);

        return response()->json(self::payload($task), 201);
    }

    public function complete(Request $request, Task $task)
    {
        return self::setStatus($request, $task, 'terminee');
    }

    /** Annuler un « Fait » cliqué par erreur. */
    public function reopen(Request $request, Task $task)
    {
        return self::setStatus($request, $task, 'a_faire');
    }

    private static function setStatus(Request $request, Task $task, string $status): array
    {
        abort_unless($task->owner_id === $request->user()->id || $request->user()->isAdmin(), 403);
        $task->update(['status' => $status]);

        return self::payload($task);
    }
}
