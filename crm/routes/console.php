<?php

use App\Enums\Role;
use App\Models\Backup;
use App\Models\User;
use App\Services\Backup\Archive;
use App\Services\Backup\Backups;
use App\Services\Backup\Copy;
use App\Services\Backup\Sealed;
use App\Services\TwoFactor;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Storage;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Run on every deploy: creates the main admin account once, and never touches it afterwards.
Artisan::command('crm:ensure-admin', function () {
    $email = mb_strtolower(env('CRM_ADMIN_EMAIL', 'admin@globaleexploretours.com'));
    if (User::where('email', $email)->exists()) {
        return $this->info("Admin account $email already exists.");
    }
    $password = env('CRM_ADMIN_PASSWORD') ?: env('CRM_SEED_PASSWORD');
    if (blank($password) || strlen($password) < 12) {
        return $this->warn("Admin account $email not created: set CRM_ADMIN_PASSWORD (12 characters minimum).");
    }
    User::create(['name' => 'Administrateur', 'email' => $email, 'password' => $password, 'role' => Role::Direction, 'active' => true]);
    $this->info("Admin account $email created.");
})->purpose('Create the main admin account if it does not exist');

// Le dernier recours : plus de téléphone, plus de codes de secours, et aucun autre administrateur.
Artisan::command('crm:reset-two-factor {email}', function (string $email) {
    $user = User::where('email', mb_strtolower($email))->first();
    if (! $user) {
        return $this->error("Aucun compte $email.");
    }
    TwoFactor::reset($user);
    $this->info("Double vérification de $email effacée : elle sera à refaire à la prochaine connexion.");
})->purpose('Clear the two-factor setup of an account');

/*
 * Le CRM est perdu : sur un CRM neuf, tout reprendre d'une copie. Les étapes sont dans la fiche de secours
 * (resources/views/backup-sheet.blade.php). `--file` : un fichier .tar téléchargé, si l'espace de stockage est perdu aussi.
 */
Artisan::command('crm:restore {--copy= : numéro de la copie, la dernière sinon} {--file= : un fichier .tar téléchargé} {--force}', function () {
    if (! Sealed::ready()) {
        return $this->fail('BACKUP_KEY manque : mettez la clé de secours dans les variables.');
    }
    if ($tar = $this->option('file')) {
        $files = Archive::index($tar);
        $meta = json_decode(Sealed::openText(Archive::read($tar, $files['fiche.meta'])), true, flags: JSON_THROW_ON_ERROR);
        $copy = Copy::unseal(fn (string $to) => file_put_contents($to, Archive::read($tar, $files['donnees.data'])));
        [$documents, $counts, $at] = [$meta['documents'], $meta['counts'], $meta['taken_at']];
        $read = fn (string $path, int $p) => Archive::read($tar, $files[Backup::filePath($path, $p)]);
    } else {
        Backups::sync();
        $list = Backup::query()->complete()->latest('taken_at')->get();
        if ($list->isEmpty()) {
            return $this->fail("Aucune copie dans l'espace de stockage. Vérifiez les variables BACKUPS_.");
        }
        $this->table(['N°', 'Date', 'Clients', 'Dossiers', 'Documents'], $list->map(fn ($b) => [$b->id, $b->taken_at->format('d/m/Y H:i'), ...array_values($b->counts)]));
        $b = $this->option('copy') ? $list->find((int) $this->option('copy')) : $list->first();
        if (! $b) {
            return $this->fail('Cette copie n\'existe pas.');
        }
        $copy = Copy::of($b);
        [$documents, $counts, $at] = [$b->documents, $b->counts, $b->taken_at->toIso8601String()];
        $read = fn (string $path, int $p) => Storage::disk('backups')->get(Backup::filePath($path, $p));
    }

    if (! in_array($copy->header['app_key'], [config('app.key'), ...config('app.previous_keys', [])], true)) {
        $this->warn('Cette copie a été faite avec une autre APP_KEY. Mettez celle-ci dans les variables, puis relancez :');
        $this->line($copy->header['app_key']);

        return $this->fail('Rien n\'a été changé.');
    }
    $this->info("Copie du $at : {$counts['clients']} clients, {$counts['trips']} dossiers, {$counts['documents']} documents.");
    if (! $this->option('force') && ! $this->confirm('Tout ce qui est dans ce CRM sera remplacé. Continuer ?')) {
        return $this->fail('Rien n\'a été changé.');
    }
    Backups::rebuild($copy, $documents, $read);
    $this->info('Le CRM est de retour. Chacun se connecte avec son mot de passe habituel.');
})->purpose('Rebuild an empty CRM from a backup');
