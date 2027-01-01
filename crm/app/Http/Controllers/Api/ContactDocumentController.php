<?php

namespace App\Http\Controllers\Api;

use App\Enums\TripFileStatus;
use App\Http\Controllers\Concerns\HandlesFiles;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\Document;
use App\Models\Traveler;
use App\Models\TripFile;
use App\Models\User;
use App\Services\DocumentStore;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Les documents vus depuis la fiche du client : ceux qui attendent un voyage, puis ceux de ses voyages. */
class ContactDocumentController extends Controller
{
    use HandlesFiles;

    private const NOT_YOURS = 'Seule la direction supprime un document ajouté par quelqu\'un d\'autre.';

    /** Une facture de fournisseur n'est pas un document du client : elle ne se voit que dans le dossier. */
    private static function reach(Contact $c, User $user, bool $gone = false): Builder
    {
        return Document::query()->when($gone, fn ($q) => $q->withTrashed())->saved()->where('type', '!=', Document::SUPPLIER_INVOICE)
            ->where(fn ($q) => $q->where(fn ($w) => $w->where('contact_id', $c->id)->whereNull('trip_file_id'))
                ->orWhereIn('trip_file_id', TripFile::query()->visibleTo($user)->where('contact_id', $c->id)->select('id')));
    }

    public static function payload(Contact $c, User $user): array
    {
        $trips = TripFile::query()->visibleTo($user)->where('contact_id', $c->id)->where('status', '!=', TripFileStatus::Cancelled)->with('travelers')->latest('id')->get();

        return [
            'documents' => self::reach($c, $user)->with('author:id,name')->orderByDesc('saved_at')->orderByDesc('id')->get()->map(fn (Document $d) => DocumentController::shape($d) + [
                'trip_file_id' => $d->trip_file_id,
                'kept' => $d->trip_file_id === null && $d->type === Document::PASSPORT ? $d->setRelation('contact', $c)->kept() : null,
            ])->values(),
            'documents_ready' => DocumentStore::ready(),
            'document_trips' => $trips->map(fn (TripFile $f) => [
                'id' => $f->id, 'name' => $f->circuit ?: $f->reference, 'passports' => $f->keepsPassports(),
                'travelers' => $f->travelers->map(fn (Traveler $t) => $t->only(['id', 'first_name', 'last_name']))->values(),
            ])->values(),
        ];
    }

    public function part(Request $request, Contact $contact, string $uid, int $part)
    {
        $this->authorize('update', $contact);

        return $this->receive($request, 'contact_id', $contact->id, $uid, $part);
    }

    public function store(Request $request, Contact $contact)
    {
        $this->authorize('update', $contact);
        $user = $request->user();
        $data = $request->validate([
            'files' => ['required', 'array', 'min:1', 'max:30'],
            'files.*.uid' => ['required', 'uuid', 'distinct'],
            'files.*.size' => ['required', 'integer'],
            'files.*.name' => ['required', 'string', 'max:150'],
            'files.*.type' => ['required', Rule::in(Document::ON_RECORD)],
            'files.*.traveler_id' => ['nullable', 'integer'],
            'trip_file_id' => ['nullable', 'integer'],
        ], ['files.*.type.*' => 'Choisissez un type.', 'files.*.name.*' => 'Donnez un nom au document.']);

        $ids = DB::transaction(function () use ($data, $contact, $user) {
            $trip = $this->trip($contact, $user, $data['trip_file_id'] ?? null);
            $fresh = collect();
            $ids = [];
            foreach ($data['files'] as $f) {
                $d = Document::query()->where('contact_id', $contact->id)->where('created_by', $user->id)->where('uid', $f['uid'])->lockForUpdate()->first();
                abort_unless($d && $d->size === $f['size'], 422, 'Un fichier n\'est pas arrivé en entier. Réessayez.');
                $ids[] = $d->id;
                if ($d->saved_at) {
                    continue; // la même demande, reçue deux fois
                }
                $d->fill(['type' => $f['type'], 'name' => trim($f['name']), 'saved_at' => now()]);
                $trip ? $d->moveTo($trip, $f['traveler_id'] ?? null) : $d->save();
                $fresh->push($d);
            }
            self::told('document.added', $trip ?? $contact, $fresh);

            return $ids;
        });

        return self::payload($contact, $user) + ['document_ids' => $ids];
    }

    public function update(Request $request, Contact $contact, int $document)
    {
        $this->authorize('update', $contact);
        $user = $request->user();
        $data = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'type' => ['sometimes', Rule::in(Document::ON_RECORD)],
            'trip_file_id' => ['present', 'nullable', 'integer'],
            'traveler_id' => ['nullable', 'integer'],
        ], ['name.required' => 'Donnez un nom au document.']);

        DB::transaction(function () use ($data, $contact, $document, $user) {
            $d = self::reach($contact, $user)->lockForUpdate()->findOrFail($document);
            $d->name = trim($data['name']);
            if ($d->trip_file_id === null) {
                $d->type = $data['type'] ?? $d->type;
            }
            $this->move($contact, $user, $d, $data['trip_file_id'], $data['traveler_id'] ?? null);
        });

        return self::payload($contact, $user);
    }

    /** Ranger, retirer, remettre : « Annuler » est la même demande à l'envers. */
    public function change(Request $request, Contact $contact)
    {
        $this->authorize('update', $contact);
        $user = $request->user();
        $data = $request->validate([
            'delete' => ['array', 'max:200'], 'delete.*' => ['integer'],
            'restore' => ['array', 'max:200'], 'restore.*' => ['integer'],
            'move' => ['array', 'max:200'], 'move.*.id' => ['required', 'integer', 'distinct'],
            'move.*.trip_file_id' => ['present', 'nullable', 'integer'], 'move.*.traveler_id' => ['nullable', 'integer'],
        ]);
        DB::transaction(function () use ($data, $contact, $user) {
            $back = self::reach($contact, $user, true)->onlyTrashed()->whereKey($data['restore'] ?? [])->get();
            $gone = self::reach($contact, $user)->whereKey($data['delete'] ?? [])->get();
            foreach ($back->concat($gone) as $d) {
                abort_unless($d->removableBy($user), 403, self::NOT_YOURS);
            }
            abort_if($back->count() < count($data['restore'] ?? []), 422, 'Ces documents sont effacés pour de bon.');
            $back->each->restore();
            $gone->each->delete();
            foreach (['document.restored' => $back, 'document.removed' => $gone] as $action => $list) {
                foreach ($list->groupBy(fn (Document $d) => $d->trip_file_id ?? 0) as $trip => $some) {
                    self::told($action, $trip ? TripFile::query()->findOrFail($trip) : $contact, $some);
                }
            }
            foreach ($data['move'] ?? [] as $m) {
                $d = self::reach($contact, $user)->lockForUpdate()->find($m['id']) ?? abort(422, 'Un de ces documents n\'existe plus. Rechargez la page.');
                $this->move($contact, $user, $d, $m['trip_file_id'], $m['traveler_id'] ?? null);
            }
        });

        return self::payload($contact, $user);
    }

    /** Seulement ceux qui attendent un voyage : les autres s'ouvrent par leur dossier. */
    public function file(Request $request, Contact $contact, Document $document)
    {
        $this->authorize('view', $contact);
        abort_unless($document->contact_id === $contact->id && $document->trip_file_id === null && $document->saved_at !== null, 404);

        return $this->send($request, $contact, $document);
    }

    private function trip(Contact $contact, User $user, ?int $id): ?TripFile
    {
        if (! $id) {
            return null;
        }
        $trip = TripFile::query()->visibleTo($user)->where('contact_id', $contact->id)->find($id) ?? abort(422, 'Ce voyage n\'existe plus. Rechargez la page.');
        $this->authorize('update', $trip);

        return $trip;
    }

    private function move(Contact $contact, User $user, Document $d, ?int $to, ?int $traveler): void
    {
        if ($d->trip_file_id === $to) {
            $d->save();

            return;
        }
        // Reprendre à un voyage un papier que quelqu'un d'autre y a mis : la direction. Le rendre à la fiche d'où il vient : tout le monde.
        abort_unless($d->trip_file_id === null || $d->removableBy($user) || ($to === null && $d->contact_id === $contact->id), 403, 'Seule la direction déplace un document ajouté par quelqu\'un d\'autre.');
        $trip = $this->trip($contact, $user, $to);
        $trip ? $d->moveTo($trip, $traveler) : $d->backTo($contact);
        ActivityLog::record($trip ? 'document.moved' : 'document.returned', $trip ?? $contact, null, $d->only(['type', 'name']));
    }

    private static function told(string $action, Contact|TripFile $where, $documents): void
    {
        if ($documents->isNotEmpty()) {
            ActivityLog::record($action, $where, null, $documents->count() > 1 ? ['count' => $documents->count()] : $documents->first()->only(['type', 'name']));
        }
    }
}
