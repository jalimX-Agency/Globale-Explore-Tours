<?php

namespace Database\Seeders;

use App\Enums\Role;
use App\Models\Apporteur;
use App\Models\Contact;
use App\Models\TravelRequest;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Comptes de départ (adresses de la décision n°6). Le mot de passe vient de CRM_SEED_PASSWORD :
 * jamais écrit dans le code. Refuse de tourner en production avec des données fictives.
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $password = env('CRM_SEED_PASSWORD');
        if (blank($password) || strlen($password) < 12) {
            throw new \RuntimeException('Définissez CRM_SEED_PASSWORD (12 caractères minimum).');
        }

        $accounts = [
            ['Direction GET', 'contact@globaleexploretours.com', Role::Direction, false],
            ['Laura', 'laura.sdy@globaleexploretours.com', Role::Direction, false],
            ['Anaïs Portier', 'anais.portier@globaleexploretours.com', Role::Apporteur, true],
            ['Marjorie Herr', 'marjorie.herr@globaleexploretours.com', Role::Apporteur, true],
        ];
        if ($tech = env('CRM_TECH_ADMIN_EMAIL')) {
            $accounts[] = ['Mohamed', $tech, Role::TechAdmin, false];
        }

        $apporteurs = [];
        foreach ($accounts as [$name, $email, $role, $isApporteur]) {
            // firstOrCreate: seeding again must never reset a password someone has since changed.
            $user = User::firstOrCreate(['email' => $email], ['name' => $name, 'password' => $password, 'role' => $role, 'active' => true]);
            if ($isApporteur) {
                $apporteurs[$email] = Apporteur::firstOrCreate(['user_id' => $user->id], ['name' => $name, 'started_on' => now()]);
            }
        }

        if (app()->environment('production') || ! env('CRM_SEED_DEMO')) {
            return;
        }

        $demo = [
            ['Camille', 'Martin', 'camille.martin@example.test', 'France', 'Maroc — Marrakech & désert'],
            ['Lucas', 'Bernard', 'lucas.bernard@example.test', 'Belgique', 'Maroc — villes impériales'],
            ['Sofia', 'Garcia', 'sofia.garcia@example.test', 'Espagne', 'Egypte — croisière sur le Nil'],
        ];
        $anais = $apporteurs['anais.portier@globaleexploretours.com'] ?? null;
        foreach ($demo as $i => [$first, $last, $email, $country, $dest]) {
            $c = Contact::firstOrCreate(['email_normalized' => $email], [
                'first_name' => $first, 'last_name' => $last, 'email' => $email, 'country' => $country,
                'source' => 'site', 'apporteur_id' => $i === 0 ? $anais?->id : null,
            ]);
            TravelRequest::firstOrCreate(['contact_id' => $c->id], [
                'destination' => $dest, 'apporteur_id' => $c->apporteur_id, 'source' => 'site',
                'next_follow_up_at' => $i === 2 ? null : now()->addDays($i),
            ]);
        }
    }
}
