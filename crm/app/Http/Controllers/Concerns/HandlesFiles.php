<?php

namespace App\Http\Controllers\Concerns;

use App\Models\ActivityLog;
use App\Models\Document;
use App\Services\DocumentStore;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Recevoir un fichier et le rendre, qu'il soit dans un dossier de voyage ou sur une fiche client. */
trait HandlesFiles
{
    /** Un morceau, dans l'ordre. Le renvoyer après une coupure ne change rien. `$column` : trip_file_id ou contact_id. */
    private function receive(Request $request, string $column, int $owner, string $uid, int $part)
    {
        abort_unless(DocumentStore::ready(), 503, 'Le stockage des documents n\'est pas encore branché.');
        abort_unless(Str::isUuid($uid), 404);
        $bytes = $request->getContent();
        $length = strlen($bytes);
        abort_if($length === 0 || $length > DocumentStore::PART_BYTES, 422, 'Ce morceau de fichier est incomplet. Réessayez.');

        $d = Document::withTrashed()->firstOrCreate(['uid' => $uid], [$column => $owner, 'created_by' => $request->user()->id, 'path' => Str::random(40)]);
        abort_unless($d->{$column} === $owner && $d->created_by === $request->user()->id && $d->saved_at === null && ! $d->trashed(), 409, 'Ce fichier est déjà rangé.');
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

    /** Le fichier lui-même. Ouvrir un passeport laisse une trace sur le dossier ou la fiche, comme afficher son numéro (RG12). */
    private function send(Request $request, Model $owner, Document $document)
    {
        // Lu avant de répondre : une panne du stockage donne une erreur, pas un fichier coupé.
        $first = DocumentStore::part($document, 0);
        if ($document->type === Document::PASSPORT) {
            $again = ActivityLog::query()->where('action', 'document.passport_viewed')->where('user_id', $request->user()->id)->where('subject_type', $owner->getMorphClass())
                ->where('subject_id', $owner->getKey())->where('created_at', '>', now()->subMinutes(10))->get()->contains(fn ($l) => ($l->after['document_id'] ?? null) === $document->id);
            if (! $again) {
                ActivityLog::record('document.passport_viewed', $owner, null, ['document_id' => $document->id, 'name' => $document->traveler ? $document->traveler->name() : $document->holder()]);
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
}
