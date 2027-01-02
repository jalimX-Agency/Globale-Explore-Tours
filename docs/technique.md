# Documentation technique

Site public et CRM de Globale Explore Tours. Version de janvier 2027, phase 1 du cahier des charges.

Pour la personne qui reprend le code ou l'exploitation. Les guides d'utilisation sont dans `docs/guides/`.

## Vue d'ensemble

```
Visiteur ──► Site Next.js (Vercel) ──► base du site (Neon)
Équipe   ──► /admin, même site    ──► API du CRM, Laravel (Railway) ──► base du CRM (PostgreSQL, Railway)
                                                                     └─► documents chiffrés (Cloudflare R2)
```

| Partie | Dossier | Hébergeur | Rôle |
| --- | --- | --- | --- |
| Site public et administration | racine, `src/` | Vercel | Pages publiques, console du site, écrans du CRM, envoi des emails |
| API du CRM | `crm/` | Railway | Règles de gestion, droits, PDF, sauvegardes |
| Base du site | `prisma/schema.prisma` | Neon | Régions, destinations, voyages, articles, témoignages |
| Base du CRM | `crm/database/migrations` | Railway | Comptes, clients, devis, dossiers, paiements, journal |
| Fichiers | | Cloudflare R2 | Photos du site (public) ; documents des clients et sauvegardes (privés, chiffrés) |
| Emails | `src/lib/*email*`, `*-alert.ts` | Resend | Accusés de réception, devis, alertes, résumé du matin |

Trois choix à connaître avant de modifier :

- **Les comptes n'existent que dans le CRM.** La console du site utilise la même connexion.
- **Le navigateur ne parle jamais au CRM.** Le site appelle l'API côté serveur (`src/lib/crm.ts`) ; le jeton reste dans un cookie chiffré.
- **Le CRM n'envoie pas d'email.** Il décide, le site envoie.

Le détail de chaque module est dans [crm/AGENTS.md](../crm/AGENTS.md). Le plan du site public est dans [architecture-site.md](architecture-site.md).

## Mettre en ligne

Il n'y a qu'une branche, `main`. Un `git push` met en production le site (Vercel) et le CRM (Railway) en même temps. Railway lance les migrations de la base avant de basculer (`crm/railway.json`).

Avant un `push` :

```bash
cd crm && php artisan test && vendor/bin/pint --test && cd ..
npx tsc --noEmit -p .
npx eslint src
```

À savoir :

- La construction du site lit la base Neon. Si Neon est arrêtée (limite de l'offre gratuite), la construction échoue et l'ancienne version reste en ligne.
- Le site et le CRM ne basculent pas à la même seconde. Une réponse de l'API qui change doit rester lisible par l'ancien site.
- Revenir en arrière : Vercel, « Deployments », « Instant Rollback » ; Railway, « Deployments », « Redeploy » sur l'avant-dernier. Les migrations ne reviennent pas en arrière toutes seules.

## Variables

Les valeurs sont chez les hébergeurs, jamais dans le dépôt.

### Site (Vercel)

| Variable | Sert à |
| --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | Base Neon : adresse partagée pour le site, adresse directe pour les migrations |
| `NEXTAUTH_SECRET`, `NEXTAUTH_URL` | Chiffrer la session. Changer le secret déconnecte tout le monde |
| `CRM_API_URL` | Adresse de l'API du CRM |
| `CRM_INTAKE_KEY` | Clé des formulaires et des tâches de nuit. Même valeur que sur Railway |
| `RESEND_API_KEY` | Envoi des emails |
| `CRON_SECRET` | Signe les deux tâches planifiées. Sans elle, ni résumé du matin ni sauvegarde de nuit |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `NEXT_PUBLIC_R2_URL` | Photos du site |
| `BLOG_API_KEY` | Publication automatique des articles |
| `NEXT_PUBLIC_GA_ID`, `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`, `NEXT_PUBLIC_BING_SITE_VERIFICATION` | Mesure d'audience et moteurs de recherche |

### CRM (Railway)

| Variable | Sert à |
| --- | --- |
| `APP_KEY` | Chiffre les passeports, les documents et la double vérification. **La perdre rend ces données illisibles** |
| `APP_ENV`, `DB_CONNECTION`, `DATABASE_URL`, `CACHE_STORE` | Environnement et base PostgreSQL |
| `CRM_INTAKE_KEY` | Même valeur que sur Vercel |
| `DOCUMENTS_BUCKET`, `DOCUMENTS_ENDPOINT`, `DOCUMENTS_KEY`, `DOCUMENTS_SECRET` | Espace privé des documents |
| `BACKUPS_BUCKET`, `BACKUPS_ENDPOINT`, `BACKUPS_KEY`, `BACKUPS_SECRET` | Espace privé des sauvegardes, séparé du précédent |
| `BACKUP_KEY` | Chiffre les sauvegardes. À garder aussi hors de Railway |
| `CRM_ADMIN_EMAIL`, `CRM_ADMIN_PASSWORD` | Crée le premier compte, une seule fois |

## Tâches automatiques

Planifiées dans `vercel.json`, en heure universelle. En France : une heure de plus l'hiver, deux l'été.

| Heure | Adresse | Travail |
| --- | --- | --- |
| 2 h | `/api/cron/nuit` | Sauvegarde du CRM, étape par étape |
| 6 h | `/api/cron/matin` | Résumé du matin, alertes restées en attente, signalement d'une nuit sans sauvegarde |

Les durées de conservation (passeports, journal, prospects) s'appliquent pendant l'usage du CRM, sans tâche à part.

## Sauvegarder et restaurer

- **Chaque nuit**, une copie chiffrée de la base et des documents part dans l'espace des sauvegardes. L'écran est dans Réglages, Sauvegardes, pour l'administrateur technique seulement. Il permet aussi de faire une copie tout de suite et de la télécharger.
- **Le CRM s'ouvre encore** : restaurer depuis cet écran, tout ou un seul client. Une copie de l'état actuel se fait d'abord.
- **Le CRM est perdu** : suivre la « Fiche de secours », téléchargeable depuis le même écran. À imprimer et à garder avec `BACKUP_KEY`. Elle se termine par :

```bash
php artisan crm:restore                # la dernière copie
php artisan crm:restore --copy=12      # une copie précise
php artisan crm:restore --file=x.tar   # un fichier téléchargé
```

Le site public n'est pas dans ces copies : son code est dans Git, son contenu dans Neon, ses photos dans R2.

## Dépanner

| Ce qu'on voit | À regarder |
| --- | --- |
| « Le CRM ne répond pas » | Railway : le service, puis la base. `https://<adresse du CRM>/up` doit répondre |
| Une demande du site n'arrive pas dans le CRM | Elle attend dans Neon. Page Demandes : un bouton la renvoie. Vérifier `CRM_INTAKE_KEY` des deux côtés |
| Aucun email ne part | `RESEND_API_KEY`, puis le tableau de bord Resend |
| Pas d'email du matin | `CRON_SECRET` sur Vercel, puis le choix de la personne dans Mon profil |
| Le site affiche un ancien contenu | Les pages publiques sont gardées 7 jours. Un enregistrement dans la console les rafraîchit |
| La construction Vercel échoue avec « Can't reach database server » | Neon est arrêtée : relancer la construction quand elle est revenue |
| Un code de connexion par email n'arrive pas | `RESEND_API_KEY`, `CRM_INTAKE_KEY`, puis les indésirables. Le CRM crée le code, le site l'envoie ; il marche 10 minutes |
| Un administrateur a perdu son téléphone, ou sa boîte email | Un autre administrateur le réinitialise dans Équipe et accès. S'il n'y en a plus : `php artisan crm:reset-two-factor email` |
| Une erreur se répète | L'administrateur technique reçoit un email à la troisième dans la journée. Le détail est dans les journaux de Railway |

## Modifier le code sans surprise

- Une règle sensible va dans `app/Models`, `app/Services` ou `app/Policies`, avec un test. Jamais seulement à l'écran.
- Les montants sont en centimes, en nombres entiers.
- Une nouvelle table rattachée à un client s'ajoute aux sauvegardes (`Snapshot::owned()`), à la copie et à l'effacement des données personnelles (`PersonalData`).
- Un nouveau prestataire qui reçoit des données s'ajoute au registre (`Register::COMPANIES`).
- L'aspect de l'administration vient de `src/app/admin/ds/tokens.css` et `src/components/admin/ui/`. Le site public a ses propres composants, dans `src/components/ui/`.
- Ce projet utilise Next.js 16 : lire le guide concerné dans `node_modules/next/dist/docs/` avant d'écrire du code.
- **Visites guidées (bouton « ? »).** Les textes sont dans `src/components/admin/help/steps.ts`, la liste des pages dans `src/lib/tours.ts`. Une page gagne une nouveauté : ajouter l'étape avec `since: 2` et passer la page à `version: 2`. Les personnes qui connaissent déjà la page ne verront que cette étape. Une section visée par un `data-tour` qui disparaît est simplement sautée.
