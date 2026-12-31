<?php

use App\Enums\Role;
use App\Models\User;
use App\Services\TwoFactor;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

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
