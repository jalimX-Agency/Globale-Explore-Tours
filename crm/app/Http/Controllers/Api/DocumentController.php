<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Document;
use App\Models\TripFile;
use App\Services\DocumentStore;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Les documents d'un dossier : un fichier arrive par morceaux, puis on dit ce qu'il est. */
class DocumentController extends Controller
{
    public static function shape(Document $d): array
    {
        return $d->only(['id', 'type', 'name', 'size', 'traveler_id', 'client_has_old']) + [
            'ext' => Document::FORMATS[$d->mime] ?? 'pdf',
            'added_at' => $d->saved_at->toIso8601String(),
            'added_by' => $d->author?->name,
            'sent_at' => $d->sent_at?->toIso8601String(),
            'can_delete' => $d->removableBy(auth()->user()),
        ];
    }

    /** Un morceau, dans l'ordre. Le renvoyer après une coupure ne change rien. */
    public function part(Request $request, TripFile $tripFile, string $uid, int $part)
    {
        $this->authorize('update', $tripFile);
        abort_unless(DocumentStore::ready(), 503, 'Le stockage des documents n\'est pas encore branché.');
        abort_unless(Str::isUuid($uid), 404);
        $bytes = $request->getContent();
        $length = strlen($bytes);
        abort_if($length === 0 || $length > DocumentStore::PART_BYTES, 422, 'Ce morceau de fichier est incomplet. Réessayez.');

        $d = Document::withTrashed()->firstOrCreate(['uid' => $uid], ['trip_file_id' => $tripFile->id, 'created_by' => $request->user()->id, 'path' => Str::random(40)]);
        abort_unless($d->trip_file_id === $tripFile->id && $d->created_by === $request->user()->id && $d->saved_at === null && ! $d->trashed(), 409, 'Ce fichier est déjà rangé.');
        if ($part < $d->parts) {
            return response()->noContent();
        }
        abort_unless($part === $d->parts, 409, 'Il manque le début du fichier. Réessayez.');
        if ($part === 0) {
            $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
            abort_unless(isset(Document::FORMATS[$mime]), 422, 'Format refusé. Ajoutez un PDF ou une photo.');
            $d->mime = $mime;
        }
        abort_if($d->size + $length > Document::MAX_BYTES, 422, 'Trop lourd : 15 Mo au plus.');
        DocumentStore::putPart($d, $part, $bytes);
        $d->fill(['size' => $d->size + $length, 'parts' => $part + 1])->save();

        return response()->noContent();
    }

    /** Range les fichiers reçus. `replaces` : le nouveau prend la place, le nom et la personne de l'ancien. */
    public function store(Request $request, TripFile $tripFile)
    {
        $this->authorize('update', $tripFile);
        $user = $request->user();
        $data = $request->validate([
            'files' => ['required', 'array', 'min:1', 'max:30'],
            'files.*.uid' => ['required', 'uuid', 'distinct'],
            'files.*.size' => ['required', 'integer'],
            'files.*.name' => ['required', 'string', 'max:150'],
            'files.*.type' => ['required', Rule::in(self::types($request))],
            'files.*.traveler_id' => ['nullable', 'integer', Rule::exists('travelers', 'id')->where('trip_file_id', $tripFile->id)],
            'replaces' => ['nullable', 'integer'],
        ], ['files.*.type.*' => 'Choisissez le type de chaque document.', 'files.*.name.*' => 'Donnez un nom à chaque document.']);
        $replaces = $data['replaces'] ?? null;
        abort_if($replaces && count($data['files']) !== 1, 422);
        foreach ($data['files'] as $f) {
            abort_if($f['type'] === Document::PASSPORT && blank($f['traveler_id'] ?? null), 422, 'Dites à qui est chaque passeport.');
        }

        $ids = DB::transaction(function () use ($data, $tripFile, $user, $replaces) {
            $ids = [];
            foreach ($data['files'] as $f) {
                $d = Document::query()->where('trip_file_id', $tripFile->id)->where('created_by', $user->id)->where('uid', $f['uid'])->lockForUpdate()->first();
                abort_unless($d && $d->size === $f['size'], 422, 'Un fichier n\'est pas arrivé en entier. Réessayez.');
                $ids[] = $d->id;
                if ($d->saved_at) {
                    continue; // la même demande, reçue deux fois
                }
                $values = ['type' => $f['type'], 'name' => trim($f['name']), 'traveler_id' => $f['traveler_id'] ?? null];
                if ($replaces) {
                    $old = $tripFile->documents()->visibleTo($user)->lockForUpdate()->findOrFail($replaces);
                    abort_unless($old->removableBy($user), 403, 'Seule la direction remplace un document ajouté par quelqu\'un d\'autre.');
                    $values = $old->only(['type', 'name', 'traveler_id']) + ['client_has_old' => $old->sent_at !== null || $old->client_has_old];
                    $old->delete();
                    ActivityLog::record('document.replaced', $tripFile, null, $old->only(['type', 'name']));
                }
                $d->fill($values + ['saved_at' => now()])->save();
                $saved = $d;
            }
            if (isset($saved) && ! $replaces) {
                ActivityLog::record('document.added', $tripFile, null, count($ids) > 1 ? ['count' => count($ids)] : $saved->only(['type', 'name']));
            }

            return $ids;
        });

        return response()->json(TripFileController::payload($tripFile->fresh()) + ['document_ids' => $ids]);
    }

    public function update(Request $request, TripFile $tripFile, Document $document)
    {
        $this->reach($request, $tripFile, $document, 'update');
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:150'],
            'type' => ['sometimes', 'required', Rule::in(self::types($request))],
            'traveler_id' => ['sometimes', 'nullable', 'integer', Rule::exists('travelers', 'id')->where('trip_file_id', $tripFile->id)],
        ], ['name.required' => 'Donnez un nom au document.']);
        $document->fill($data);
        abort_if($document->type === Document::PASSPORT && ! $document->traveler_id, 422, 'Dites à qui est ce passeport.');
        $document->save();

        return TripFileController::payload($tripFile->fresh());
    }

    /** Retire et remet : « Défaire » est la même demande à l'envers. */
    public function change(Request $request, TripFile $tripFile)
    {
        $this->authorize('update', $tripFile);
        $user = $request->user();
        $data = $request->validate([
            'delete' => ['array', 'max:200'], 'delete.*' => ['integer'],
            'restore' => ['array', 'max:200'], 'restore.*' => ['integer'],
        ]);
        DB::transaction(function () use ($data, $tripFile, $user) {
            $mine = fn () => Document::withTrashed()->saved()->visibleTo($user)->where('trip_file_id', $tripFile->id);
            $back = $mine()->onlyTrashed()->whereKey($data['restore'] ?? [])->get();
            $gone = $mine()->whereNull('deleted_at')->whereKey($data['delete'] ?? [])->get();
            foreach ($back->concat($gone) as $d) {
                abort_unless($d->removableBy($user), 403, 'Seule la direction supprime un document ajouté par quelqu\'un d\'autre.');
            }
            abort_if($back->count() < count($data['restore'] ?? []), 422, 'Ces documents sont effacés pour de bon.');
            $back->each->restore();
            $gone->each->delete();
            foreach (['document.restored' => $back, 'document.removed' => $gone] as $action => $list) {
                if ($list->isNotEmpty()) {
                    ActivityLog::record($action, $tripFile, null, $list->count() > 1 ? ['count' => $list->count()] : $list->first()->only(['type', 'name']));
                }
            }
        });

        return TripFileController::payload($tripFile->fresh());
    }

    /** Le fichier lui-même. Ouvrir un passeport laisse une trace, comme afficher son numéro (RG12). */
    public function file(Request $request, TripFile $tripFile, Document $document)
    {
        $this->reach($request, $tripFile, $document, 'view');
        // Lu avant de répondre : une panne du stockage donne une erreur, pas un fichier coupé.
        $first = DocumentStore::part($document, 0);
        if ($document->type === Document::PASSPORT) {
            $name = $document->traveler?->name();
            $again = ActivityLog::query()->where('action', 'document.passport_viewed')->where('user_id', $request->user()->id)->where('subject_type', $tripFile->getMorphClass())
                ->where('subject_id', $tripFile->id)->where('created_at', '>', now()->subMinutes(10))->get()->contains(fn ($l) => ($l->after['document_id'] ?? null) === $document->id);
            if (! $again) {
                ActivityLog::record('document.passport_viewed', $tripFile, null, ['document_id' => $document->id, 'name' => $name]);
            }
        }

        return response()->stream(function () use ($document, $first) {
            echo $first;
            for ($i = 1; $i < $document->parts; $i++) {
                echo DocumentStore::part($document, $i);
                flush();
            }
        }, 200, [
            'Content-Type' => $document->mime,
            'Content-Length' => $document->size,
            'Cache-Control' => 'private, no-store',
            'X-Filename' => rawurlencode($document->filename()),
        ]);
    }

    private function reach(Request $request, TripFile $tripFile, Document $document, string $ability): void
    {
        $this->authorize($ability, $tripFile);
        abort_unless($document->trip_file_id === $tripFile->id && $document->saved_at !== null, 404);
        abort_if($document->type === Document::SUPPLIER_INVOICE && ! $request->user()->isAdmin(), 404);
    }

    /** @return string[] */
    private static function types(Request $request): array
    {
        return $request->user()->isAdmin() ? Document::TYPES : array_values(array_diff(Document::TYPES, [Document::SUPPLIER_INVOICE]));
    }
}
