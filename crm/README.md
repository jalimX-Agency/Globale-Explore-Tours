# CRM de Globale Explore Tours

Clients, devis, dossiers de voyage, commissions et rapports de l'agence. Ce dossier est l'API (Laravel 13, PHP 8.4). Les écrans sont dans l'administration du site, sous `/admin/crm`.

- Comprendre l'ensemble, le mettre en ligne, le dépanner : [docs/technique.md](../docs/technique.md)
- Règles de gestion et choix techniques, module par module : [AGENTS.md](AGENTS.md)

## Le lancer sur son ordinateur

Il faut PHP 8.4, Composer et Node. La base locale est un fichier SQLite ; elle ne touche jamais la production.

Créez `crm/.env` (il n'est pas dans le dépôt) avec au moins :

```ini
APP_ENV=local
APP_KEY=
DB_CONNECTION=sqlite
CACHE_STORE=file
CRM_INTAKE_KEY=une-valeur-de-test
```

Puis :

```bash
composer install
php artisan key:generate
touch database/database.sqlite
CRM_SEED_PASSWORD='douze-caracteres-minimum' CRM_SEED_DEMO=1 php artisan migrate:fresh --seed
php artisan serve           # http://127.0.0.1:8000
```

`migrate:fresh` efface la base indiquée dans `.env` : vérifiez `DB_CONNECTION=sqlite` avant.

Côté site, `CRM_API_URL=http://127.0.0.1:8000`, puis `npm run dev` à la racine.

## Vérifier avant d'envoyer

```bash
php artisan test            # toutes les règles sensibles
vendor/bin/pint --test      # mise en forme
```

La production tourne sur PostgreSQL. Une requête écrite à la main (`DB::raw`, `LIKE`, dates, JSON) se vérifie aussi sur PostgreSQL.

## Où trouver quoi

| Dossier | Contenu |
| --- | --- |
| `routes/api.php` | Toutes les adresses de l'API |
| `routes/console.php` | Commandes : premier administrateur, double vérification, restauration |
| `app/Models`, `app/Services` | Les règles de gestion |
| `app/Policies` | Qui a le droit de quoi |
| `resources/views` | PDF : devis, fiche de secours, données personnelles, registre |
| `tests/Feature` | Un test par règle sensible |
