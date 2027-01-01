# GET CRM (Laravel 13)

CRM sur mesure de Globale Explore Tours, dans le même dépôt que le site Next.js (dossier `crm/`, hors du build Vercel).

- Cahier des charges et décisions validées : `C:\Users\pc\Documents\JalimX\clients\Globale explore tours\crm\` (les décisions priment sur le .docx).
- Règles de gestion RG1–RG30 : implémentées dans `app/Models`, `app/Services`, `app/Policies` ; chaque règle sensible a un test dans `tests/Feature`.
- Montants en centimes (entiers), jamais de flottant. Droits vérifiés côté serveur (Policies + `scopeVisibleTo`).
- Tests : `php artisan test`. Dev local : SQLite ; production prévue : PostgreSQL sur Railway (UE).
- Ne jamais lire ni copier les fichiers sensibles du dossier administratif (identifiants, RIB).

## Intégration avec le tableau de bord Next.js
- Le CRM n'a pas d'interface propre : c'est une **API JSON** (`routes/api.php`, Sanctum). L'interface vit dans l'admin Next.js, section `/admin/crm` (`src/app/admin/(crm)`).
- Connexion : les comptes n'existent que dans ce CRM. Le site enchaîne les étapes (`src/app/admin/login/actions.ts`), puis échange le dernier ticket contre une session (`src/lib/auth.ts`). Le jeton Laravel reste dans le cookie JWT chiffré ; il n'est jamais envoyé au navigateur (`src/lib/crm.ts`, appels côté serveur uniquement).
- Les comptes « CRM seul » (apporteurs) ont le rôle `crm` : `isCrmOnly()` les exclut de toutes les actions du site et redirige `/admin` vers `/admin/crm`.
- Variable à définir côté Next (Vercel + local) : `CRM_API_URL` (ex. `http://127.0.0.1:8000` en local).
- Données de test locales : `CRM_SEED_PASSWORD=... CRM_SEED_DEMO=1 php artisan migrate:fresh --seed` (refuse de tourner sans mot de passe, ne crée pas de fausses fiches en production).

## Formulaires du site (source unique : ce CRM)
- Le site envoie à `POST /api/intake/{requests,messages}` avec l'en-tête `X-Intake-Key` (`CRM_INTAKE_KEY`, même valeur des deux côtés).
- Si l'envoi échoue, le site garde la ligne dans Neon avec un identifiant `q_…`, la renvoie plus tard puis la supprime (`src/lib/crm-intake.ts`).
- `intake_receipts` mémorise chaque envoi reçu : un renvoi ne crée pas de doublon et ne recrée pas ce qui a été supprimé.

## Newsletter (pied de page du site)
- `newsletter_subscribers` : une adresse ne compte qu'une fois confirmée depuis la boîte mail. Un abonné n'est ni une demande ni un prospect.
- Le CRM décide et compte les essais ; le site envoie l'email (`src/lib/newsletter.ts`). CRM injoignable : le visiteur voit une erreur et réessaie, rien n'attend dans Neon.
- Le CRM n'envoie pas de newsletter : l'export CSV donne les adresses confirmées, avec le lien de désinscription de chacune.

## Apporteurs et commissions
- `app/Services/Commissions.php` est la seule source : une commission est due quand le client a tout payé. Seuls les versements sont stockés ; le reste se déduit des dossiers.
- Le taux est figé sur le dossier (`trip_files.commission_rate_bp`) quand l'apporteur y est attaché : changer son taux ou le désactiver ne touche pas les voyages déjà vendus.
- Un voyage annulé ou réattribué après versement ressort en négatif et se déduit du versement suivant. Un dossier avec un versement ne se supprime pas.
- Seuls les administrateurs notent, corrigent ou suppriment un paiement client (`can_pay`), et changent le prix d'un voyage vendu : les deux peuvent rendre une commission due.
- Le CRM n'envoie pas d'argent : un versement est noté à la main, et refusé si le total affiché n'est plus le bon.
- Accès : lien valable 7 jours, une seule fois, dont la base ne garde que l'empreinte. Le site envoie l'email et affiche `/admin/acces`.

## Agences partenaires
- Réservé aux administrateurs. Un apporteur voit seulement, dans ses dossiers, l'agence qui organise et le numéro d'urgence : jamais les conditions ni l'agence qui a envoyé le client (y compris dans l'historique, clé `private`).
- Une agence liée à un dossier s'archive, elle ne se supprime pas. Un même nom (accents et majuscules ignorés) ne se crée pas deux fois.
- Les conditions sont un texte : prix d'achat, marges et paiements aux fournisseurs relèvent de la phase 2.

## Rapports et export
- `app/Services/Reports.php` fait tous les calculs. Vendu : `TripFile::scopeSold()` (acompte reçu, non annulé) à la date de création du dossier ; le tableau de bord utilise la même règle. Encaissé : paiements à leur date, moins les remboursements à la leur.
- Un apporteur n'a que ses demandes : les champs de montants n'existent pas dans sa réponse. Il peut demander un rapport avec montants (RG26), ce qui crée une notification pour les administrateurs.
- `app/Services/Places.php` range une destination écrite librement par pays, avec la liste `resources/places.php`. Un pays inconnu va dans « Autres » : ajouter le nom manquant à cette liste.
- L'export rend des lignes ; le site écrit le fichier Excel ou CSV (`src/lib/spreadsheet.ts`). Chaque export est noté au journal avec son auteur.

## Comptes et sécurité
- Trois rôles (`app/Enums/Role.php`). Direction et administrateur technique ont les mêmes droits, sauf les sauvegardes, réservées au second.
- Double vérification (`app/Services/TwoFactor.php`) : obligatoire pour les administrateurs, 7 jours après leur première connexion, facultative pour les apporteurs. Un code ne sert qu'une fois. Les secrets sont chiffrés avec `APP_KEY` : la perdre oblige chacun à refaire la sienne.
- Cinq mots de passe faux bloquent l'email 15 minutes ; choisir un nouveau mot de passe par le lien rouvre l'accès. « Mot de passe oublié » répond toujours la même chose.
- Personne n'agit sur son propre compte dans `/team`, ce qui laisse toujours un administrateur. Ajouter un administrateur, changer un email ou un rôle, réinitialiser : mot de passe demandé.
- Couper un accès ferme ses sessions et ne supprime rien. La console du site le vérifie aussi à chaque page et action (`assertAdmin`, `src/lib/admin-auth.ts`), sauf si le CRM ne répond pas.
- Dernier recours, si plus aucun administrateur n'entre : `php artisan crm:reset-two-factor email`.

## Sauvegardes
- `app/Services/Backup/` : `Sealed` (chiffrement par `BACKUP_KEY`), `Snapshot` (écrire et remettre la base), `Copy` (lire une copie), `Archive` (le fichier .tar), `Backups` (la marche à suivre). La base est lue table par table en PHP : `pg_dump` n'existe pas sur Railway, et les tests tournent sur SQLite.
- Le site appelle `/intake/backup` chaque nuit (`/api/cron/nuit`), étape par étape, et envoie l'email d'alerte. Le matin, il signale aussi une nuit manquée ou un CRM muet.
- Une nouvelle table entre d'elle-même dans les copies. La mettre dans `LEFT_OUT` si elle ne sert qu'aux connexions, dans `PRESENT` si un retour ne doit pas la faire reculer. Une nouvelle table rattachée à un client s'ajoute aussi à `owned()`, sinon elle ne revient pas avec lui.
- Un retour depuis l'écran garde les mots de passe, les accès, le compte bancaire, les désinscriptions et le journal d'aujourd'hui, et fait d'abord une copie de maintenant. `crm:restore` remet tout, sur un CRM neuf seulement ; la marche à suivre est dans `resources/views/backup-sheet.blade.php`.
- Pendant un retour, la connexion et les entrées du site répondent 503 (`crm.open`) : le site garde les demandes et les renvoie.
- Un document dont le fichier est perdu n'arrête pas la copie : il est noté dedans et dit une fois par email.

## Recherche et journal
- `SearchController` sert la recherche de tout l'admin (Ctrl K). Il part toujours des portées `visibleTo` : un apporteur ne trouve que ses clients, jamais les archivés ni les agences. « Vus récemment » : le navigateur ne garde que des numéros, les noms sont redonnés ici avec les droits du jour.
- `ActivityLog` s'écrit et ne se modifie pas. Deux exceptions, dans ce modèle seulement : `forget()` retire d'une fiche effacée tout ce qui n'est pas dans `NOT_PERSONAL`, `tidy()` efface chaque matin les lignes de plus de 12 mois. L'historique d'un client ou d'un dossier encore présent est gardé, sans adresse IP ni anciennes coordonnées, et la page Journal ne le montre plus.
- Toute suppression d'un client, d'une demande, d'un devis ou d'un dossier appelle `forget()`.
- Une nouvelle action se déclare dans `Journal::ACTIONS` (famille, étiquette, phrase) : un test échoue sinon.
- L'administrateur technique laisse une ligne quand il ouvre des chiffres ou des commissions (`ActivityLog::consulted`), une fois par heure et par écran. Un nouvel écran de chiffres doit l'appeler.
- L'adresse IP est celle de la personne : le site la transmet avec `CRM_INTAKE_KEY`. Sans cette clé, la ligne porterait celle du serveur du site.

## Produits et départs
- `products` ne contient que les prestations vendues à côté d'un voyage (assurance, transfert). Les voyages du site restent dans la base du site, qui les lit seule (`/admin/crm/voyages`) : ne jamais les copier ici.
- Tout le monde lit les produits et s'en sert dans un devis ; seuls les administrateurs les ajoutent, les changent ou les suppriment. Un même nom (accents et majuscules ignorés) ne se crée pas deux fois.
- Une ligne de devis recopie le nom, le prix et la TVA du produit : changer ou supprimer un produit ne touche aucun devis déjà écrit. Un prix vide se saisit dans le devis, il ne vaut pas zéro.
- Un départ n'est pas une table : `DepartureController` lit les dossiers en cours, et `TripFile::missing()` dit ce qui manque. Une nouvelle chose à vérifier avant un départ s'ajoute là, avec son ton (`late`, `warn`, `quiet`).
- Places, guides, prix d'achat et marges relèvent de la phase 2.

## Import de fichiers
- Le navigateur lit le fichier Excel ou CSV (`src/lib/import/` : `read` ouvre le fichier, `columns` devine le sens des colonnes, `rows` lit chaque ligne). Le fichier n'est envoyé nulle part : seules les lignes importées arrivent ici, déjà lues.
- `app/Services/Importer.php` : `check()` dit quels clients existent déjà (email ou téléphone ; un même nom se demande), `run()` écrit tout ou rien, `undo()` retire ce que l'équipe n'a pas utilisé depuis. Le même `uid` rend le même import, jamais deux.
- Réservé aux administrateurs. Aucun email, aucune inscription, aucune commission. La fiche d'un client déjà connu n'est jamais modifiée.
- `trip_files.payment_unknown` : le fichier ne dit pas ce qui a été payé. Ce n'est pas une dette (`balanceCents()`, `scopeOwing()`), et le premier paiement noté l'enlève. Un nouvel écran qui compte des impayés passe par `scopeOwing()`.
- Sans date de retour, un voyage importé est terminé 30 jours après le départ. Sans date de vente, il compte dans les rapports le jour du départ.

## Données personnelles (RGPD)
- Tout passe par `app/Services/PersonalData.php` : `copy()` (la copie remise à la personne, notes de l'équipe comprises), `erase()` (sur demande), `due()` (fiches gardées assez longtemps). Réservé aux administrateurs.
- Rien ne s'efface seul, sauf les passeports (6 mois après le retour) : le CRM liste, un administrateur décide. Une notification par mois au plus.
- Sans vente, la fiche est supprimée (`wipe()`, partagé avec la suppression définitive). Avec une vente, elle est anonymisée (`strip()`) : voyages, paiements et commissions restent pour les rapports, et plus rien ne se modifie (`ApporteurScopedPolicy`).
- Un voyage à venir ou un compte non réglé bloque l'effacement (`blocking()`) : la demande est notée, avec un rappel.
- Une nouvelle colonne ou table qui porte une donnée personnelle se vide dans `strip()` et se lit dans `copy()`.
- Une personne effacée ou anonymisée ne revient jamais d'une sauvegarde (`Snapshot`, d'après les lignes `contact.erased` et `contact.anonymized` du journal).
- Durées (`durations()`) : prospect 3 ans après le dernier échange, comme l'annonce la page de confidentialité du site ; client 5 ans après le retour. Changer l'une demande de relire cette page.

## Étiquettes, préférences, filtres et tâches
- Étiquettes (`app/Services/Tags.php`) : partagées par toute l'équipe, gardées dans `contacts.tags`, sans table à part. Le même nom écrit autrement (accents, majuscules) est la même étiquette. Seul un administrateur renomme ou retire partout ; les filtres enregistrés suivent le nouveau nom.
- Préférences (`contacts.preferences`) : les besoins spécifiques peuvent parler de santé. Ils ne s'écrivent jamais au journal, sont repris sur le voyageur principal des dossiers à venir, et s'effacent avec la personne.
- `app/Services/ContactFilter.php` est la seule règle des onglets et des filtres de la liste des clients. Un filtre de destination regarde les demandes, les voyages vendus et les envies, rangés par pays. Un filtre enregistré n'appartient qu'à une personne.
- Tâches : un administrateur confie une tâche à n'importe qui, sauf un client que la personne ne voit pas ; un apporteur n'écrit que pour lui. `given_by` dit de qui elle vient et sonne dans la cloche. Une tâche supprimée part le lendemain (`Task::tidy()`), un rappel du CRM (`origin` autre que `manuelle`) ne se modifie pas.
- L'accueil s'ouvre sur son propre travail et les relances sans responsable (`/dashboard?owner=`) ; les nombres du haut comptent toujours toute l'agence.

## Alertes par email, sessions et gros volumes
- `App\Services\Alerts` : la même erreur 3 fois dans la journée (à l'administrateur technique), et les actions sensibles en série (10 passeports, 5 suppressions ou 5 copies RGPD dans l'heure, un export de 500 lignes, une sauvegarde téléchargée ; à la direction et à l'administrateur technique). Une fois par jour et par sujet. Une nouvelle action sensible s'ajoute à `WATCHED`.
- Le CRM n'envoie pas d'email : il pose l'en-tête `X-Crm-Alert` sur sa réponse, et le site (`src/lib/crm-alerts.ts`) vient chercher l'alerte et l'envoie. Ce qui n'a pas pu partir repart avec l'email du matin. Jamais le message d'une erreur dans une alerte : il peut contenir un client.
- Une session finit après 8 h sans activité : le CRM prolonge son jeton (`PersonalAccessToken`), le site son cookie (`src/lib/session-cookie.ts`, appelé par `src/proxy.ts`).
- Mesuré avec 50 000 clients et 20 000 dossiers : chaque écran répond en moins d'une seconde. Un rapport compte dans la base (`Reports::tally`) ou lit par morceaux (`lazy`) ; PostgreSQL n'indexe pas les liens entre tables, une nouvelle clé étrangère demande son index.

## Documents sans voyage et registre
- Un document peut attendre sur la fiche du client (`documents.contact_id`, sans `trip_file_id`) : `Document::ON_RECORD` dit lesquels. Un passeport sans voyage porte `erase_on` et s'efface seul après 6 mois ; un voyage vendu le garde jusqu'à 6 mois après le retour (`Document::purgeWaiting`).
- Le dossier de voyage propose ce qui attend (`TripFile::onRecord`), rien n'y entre sans un clic. Un fichier rangé garde `contact_id` : il peut revenir sur la fiche.
- `App\Services\Register` : le registre RGPD. Un nouveau prestataire qui reçoit des données s'ajoute à `COMPANIES`. Son pays et la date de son accord sont écrits par la direction, jamais supposés dans le code.
