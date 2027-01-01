<?php

namespace App\Http\Controllers\Api;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Backup;
use App\Models\Document;
use App\Models\Setting;
use App\Models\User;
use App\Services\Backup\Archive;
use App\Services\Backup\Backups;
use App\Services\Backup\Copy;
use App\Services\Backup\Sealed;
use App\Services\Backup\Snapshot;
use App\Services\TwoFactor;
use Dompdf\Dompdf;
use Illuminate\Http\Request;

/** Les sauvegardes. L'administrateur technique les lance et y revient ; la direction voit seulement où on en est. */
class BackupController extends Controller
{
    public function status(Request $request)
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');

        return [
            'health' => Backups::health(),
            'last_at' => Backups::last()?->taken_at->toIso8601String(),
            'keepers' => User::query()->where('role', Role::TechAdmin)->where('active', true)->orderBy('name')->pluck('name'),
        ];
    }

    public function index(Request $request)
    {
        self::keeper($request);
        if (Backups::ready() && ! Backup::query()->exists()) {
            rescue(fn () => Backups::sync());
        }
        $copies = Backup::query()->latest('taken_at')->latest('id')->get();
        $names = Document::query()->with(['tripFile:id,reference', 'contact:id,civility,first_name,last_name'])->whereIn('path', $copies->flatMap(fn (Backup $b) => Backups::lost($b))->unique())->get()
            ->mapWithKeys(fn (Document $d) => [$d->path => "{$d->name} (".($d->tripFile?->reference ?? $d->contact?->fullName()).')']);
        $tested = Backup::query()->whereNotNull('tested_at')->latest('tested_at')->first();

        return [
            'health' => Backups::health(),
            'storage' => Backups::storageReady(),
            'key' => Sealed::ready(),
            'key_checked_at' => $this->keyChecked(),
            'keep_days' => config('backups.keep_days'),
            'last_id' => Backups::last()?->id,
            'trial' => $tested ? ['at' => $tested->tested_at->toIso8601String(), 'ok' => $tested->test_ok] : null,
            'returned' => Backups::returned(),
            'warned' => User::query()->where('active', true)->where('role', '!=', Role::Apporteur)->orderBy('name')->pluck('name'),
            'copies' => $copies->map(fn (Backup $b) => self::card($b) + ['lost' => collect(Backups::lost($b))->map(fn ($p) => $names[$p] ?? null)->filter()->values()]),
        ];
    }

    private function keyChecked(): ?string
    {
        [$print, $at] = explode('|', Setting::read(Backups::KEY_CHECKED) ?? '|');

        return Sealed::ready() && $print === Sealed::print() ? $at : null; // une nouvelle clé est à vérifier de nouveau
    }

    public function start(Request $request)
    {
        self::keeper($request);
        abort_unless(Backups::ready(), 422, 'Les sauvegardes ne sont pas encore prêtes : il manque l\'espace de stockage ou la clé.');
        abort_if($this->keyChecked() === null, 422, 'Vérifiez d\'abord votre clé : sans elle, la copie serait illisible.');

        return self::card(Backups::start(Backup::MANUAL, $request->user()));
    }

    public function advance(Request $request, Backup $backup)
    {
        self::keeper($request);

        return self::card(Backups::advance($backup));
    }

    public function key(Request $request)
    {
        self::keeper($request);
        $typed = (string) $request->validate(['key' => ['required', 'string', 'max:500']], ['key.required' => 'Collez votre clé.'])['key'];
        $no = TwoFactor::attempt('backup-key:'.$request->user()->id, fn () => Sealed::isKey($typed), 'Ce n\'est pas la bonne clé. Cherchez l\'autre copie avant d\'en avoir besoin.');
        if ($no) {
            return response()->json(['message' => $no['message'], 'errors' => ['key' => [$no['message']]]], $no['status']);
        }
        Setting::updateOrCreate(['key' => Backups::KEY_CHECKED], ['value' => Sealed::print().'|'.now()->toIso8601String()]);
        ActivityLog::record('backup.key_checked');

        return ['ok' => true];
    }

    public function trial(Request $request, Backup $backup)
    {
        self::keeper($request);
        self::openable($backup);

        return ['ok' => Backups::trial($backup)];
    }

    public function losses(Request $request, Backup $backup)
    {
        self::keeper($request);
        self::openable($backup);

        return Snapshot::losses(Copy::of($backup));
    }

    public function erased(Request $request)
    {
        self::keeper($request);
        $only = $request->query('copy') ? Backup::query()->complete()->findOrFail((int) $request->query('copy')) : null;
        $only && self::openable($only);

        return ['data' => Backups::erased($only)];
    }

    public function recover(Request $request)
    {
        self::keeper($request);
        $data = $request->validate(['clients' => ['required', 'array', 'min:1', 'max:50'], 'clients.*.id' => ['required', 'integer'], 'clients.*.copy' => ['required', 'integer']], ['clients.required' => 'Choisissez au moins un client.']);
        // Seulement ceux que le CRM a vraiment effacés.
        $known = Backups::erased()->mapWithKeys(fn ($c) => [$c['id'] => true]);
        $wanted = array_values(array_filter($data['clients'], fn ($c) => $known->has((int) $c['id'])));
        try {
            $back = Backups::recover($wanted);
        } catch (\Throwable $e) {
            report($e);
            abort(422, 'Ce retour n\'a pas abouti. Rien n\'a changé dans le CRM.');
        }
        abort_unless($back, 422, 'Ces clients sont déjà dans le CRM.');

        return ['ids' => $back];
    }

    public function beginReturn(Request $request, Backup $backup)
    {
        self::keeper($request);
        $without = $request->validate(['without' => ['nullable', 'array', 'max:500'], 'without.*' => ['integer']])['without'] ?? [];
        TwoFactor::confirmPassword($request->user(), $request->input('password'));
        Backups::beginReturn($backup, $request->user(), array_values(array_map('intval', $without)));

        return ['step' => 'before'];
    }

    public function continueReturn(Request $request)
    {
        self::keeper($request);

        return Backups::continueReturn($request->user());
    }

    /** Illisible sans la clé : elle n'est pas dedans. */
    public function file(Request $request, Backup $backup)
    {
        self::keeper($request);
        abort_unless($backup->state === 'complete', 404);
        ActivityLog::record('backup.downloaded', null, null, ['taken_at' => $backup->taken_at->toIso8601String()]);

        return response()->stream(function () use ($backup) {
            Archive::send($backup, function (string $bytes) {
                echo $bytes;
                flush();
            });
        }, 200, ['Content-Type' => 'application/x-tar', 'Content-Disposition' => 'attachment; filename="sauvegarde-crm-'.$backup->taken_at->format('Y-m-d-Hi').'.tar"', 'Cache-Control' => 'private, no-store', 'X-Accel-Buffering' => 'no']);
    }

    public function sheet(Request $request)
    {
        self::keeper($request);
        $pdf = new Dompdf(['isRemoteEnabled' => false, 'isPhpEnabled' => false, 'defaultFont' => 'Helvetica', 'fontCache' => storage_path('framework/cache'), 'tempDir' => sys_get_temp_dir()]);
        $pdf->setPaper('A4');
        $pdf->loadHtml(view('backup-sheet', ['bucket' => config('filesystems.disks.backups.bucket'), 'api' => $request->getHost()])->render(), 'UTF-8');
        $pdf->render();

        return response($pdf->output(), 200, ['Content-Type' => 'application/pdf', 'Content-Disposition' => 'attachment; filename="fiche-de-secours-crm.pdf"', 'Cache-Control' => 'private, no-store']);
    }

    /** Appelé la nuit par le site, plusieurs fois, jusqu'à la fin. `new` : le premier appel. */
    public function night(Request $request)
    {
        set_time_limit(120);
        if (! Backups::ready()) {
            return ['state' => 'setup'];
        }
        $b = $request->boolean('new') ? Backups::start(Backup::NIGHT) : Backup::query()->findOrFail((int) $request->input('id'));
        if ($b->state === 'en_cours') {
            $b = Backups::advance($b);
        }
        $why = Backups::trouble($b);

        return ['state' => $b->state, 'id' => $b->id, 'alert' => $why ? ['to' => Backups::toWarn(), 'why' => $why, 'copied' => $b->state === 'complete', 'last' => Backups::last()?->taken_at->toIso8601String()] : null];
    }

    private static function card(Backup $b): array
    {
        return $b->only(['id', 'kind', 'state', 'step', 'error', 'size', 'counts', 'attempts']) + [
            'at' => $b->taken_at->toIso8601String(),
            'trial' => $b->test_ok,
            'openable' => Backups::openable($b),
        ];
    }

    private static function openable(Backup $b): void
    {
        abort_unless(Backups::openable($b), 422, 'Cette copie ne peut pas être ouverte : elle n\'est pas complète, ou la clé a changé depuis.');
    }

    private static function keeper(Request $request): void
    {
        abort_unless($request->user()->role === Role::TechAdmin, 403, 'Réservé à l\'administrateur technique.');
        set_time_limit(120);
    }
}
