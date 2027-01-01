<?php

namespace App\Services;

use App\Models\ActivityLog;
use App\Models\NewsletterSubscriber;
use App\Models\Setting;
use App\Models\TripFile;

/** Le registre des traitements (RGPD, article 30) : quelles données, pourquoi, combien de temps, et qui les garde. */
final class Register
{
    private const KEY = 'register_companies';

    /** Les entreprises qui reçoivent des données de l'agence. En ajouter une ici dès qu'un service est branché. */
    public const COMPANIES = [
        'vercel' => ['Vercel', 'Affiche le site et le CRM', 'Formulaires, pages du CRM'],
        'railway' => ['Railway', 'Base de données du CRM', 'Clients, voyages, paiements'],
        'neon' => ['Neon', 'Base de données du site', 'Catalogue, anciennes demandes'],
        'r2' => ['Cloudflare R2', 'Garde les fichiers', 'Documents chiffrés, photos, sauvegardes'],
        'resend' => ['Resend', 'Envoie les emails', 'Nom, email, contenu du message'],
        'google' => ['Google', 'Mesure les visites du site', 'Pages vues, appareil, pays du visiteur'],
        'trustpilot' => ['Trustpilot', 'Invite à donner un avis', 'Visites du site'],
    ];

    /** @return list<array{key: string, name: string, role: string, data: string, country: ?string, agreed_on: ?string}> */
    public static function companies(): array
    {
        $said = json_decode(Setting::read(self::KEY) ?? '[]', true) ?: [];

        return array_map(fn (string $key, array $c) => [
            'key' => $key, 'name' => $c[0], 'role' => $c[1], 'data' => $c[2], 'country' => $said[$key]['country'] ?? null, 'agreed_on' => $said[$key]['agreed_on'] ?? null,
        ], array_keys(self::COMPANIES), self::COMPANIES);
    }

    /** @param  array{country: ?string, agreed_on: ?string}  $values */
    public static function complete(string $company, array $values): void
    {
        $said = json_decode(Setting::read(self::KEY) ?? '[]', true) ?: [];
        $before = ($said[$company] ?? []) + ['country' => null, 'agreed_on' => null];
        if ($before == $values) {
            return;
        }
        Setting::updateOrCreate(['key' => self::KEY], ['value' => json_encode([$company => $values] + $said)]);
        ActivityLog::record('register.updated', null, $before, $values + ['name' => self::COMPANIES[$company][0]]);
    }

    /** Les durées viennent des réglages et des règles qui effacent vraiment : le registre ne peut pas dire autre chose que le CRM. */
    public static function kept(): array
    {
        ['prospect' => $prospect, 'client' => $client] = PersonalData::durations();
        $row = fn (string $name, string $why, string $data, string $basis, string $time) => compact('name', 'why', 'data', 'basis', 'time');

        return [
            $row('Demandes de voyage', 'Répondre et proposer un voyage', 'Nom, email, téléphone, pays, dates, budget, message', 'Mesures avant contrat', "$prospect ans après le dernier contact"),
            $row('Clients et voyages', 'Organiser le voyage vendu', 'Coordonnées, voyageurs, dates de naissance, échanges, préférences', 'Contrat', "$client ans après le dernier voyage"),
            $row('Passeports', 'Réserver les vols et les hôtels', 'Numéro, date de fin, copie du passeport', 'Contrat', 'Effacés seuls, '.TripFile::PASSPORT_MONTHS.' mois après le retour, ou '.TripFile::PASSPORT_MONTHS.' mois sans voyage'),
            $row('Devis, paiements et commissions', 'Facturer et tenir les comptes', 'Montants, dates, moyen de paiement', 'Obligation légale', '10 ans'),
            $row('Newsletter et offres', 'Envoyer des idées de voyage', 'Email, langue, date d\'accord', 'Consentement', 'Jusqu\'à la désinscription, puis '.NewsletterSubscriber::UNSUBSCRIBED_YEARS.' ans'),
            $row('Équipe et sécurité', 'Protéger les comptes et les données', 'Nom, email, connexions, actions faites dans le CRM', 'Intérêt légitime', ActivityLog::MONTHS === 12 ? '1 an pour le journal' : ActivityLog::MONTHS.' mois pour le journal'),
        ];
    }
}
