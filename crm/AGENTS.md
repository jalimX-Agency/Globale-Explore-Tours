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
- Trois rôles (`app/Enums/Role.php`). Direction et administrateur technique ont les mêmes droits ; les sauvegardes et réglages techniques, quand ils existeront, seront au second.
- Double vérification (`app/Services/TwoFactor.php`) : obligatoire pour les administrateurs, 7 jours après leur première connexion, facultative pour les apporteurs. Un code ne sert qu'une fois. Les secrets sont chiffrés avec `APP_KEY` : la perdre oblige chacun à refaire la sienne.
- Cinq mots de passe faux bloquent l'email 15 minutes ; choisir un nouveau mot de passe par le lien rouvre l'accès. « Mot de passe oublié » répond toujours la même chose.
- Personne n'agit sur son propre compte dans `/team`, ce qui laisse toujours un administrateur. Ajouter un administrateur, changer un email ou un rôle, réinitialiser : mot de passe demandé.
- Couper un accès ferme ses sessions et ne supprime rien. La console du site le vérifie aussi à chaque page et action (`assertAdmin`, `src/lib/admin-auth.ts`), sauf si le CRM ne répond pas.
- Dernier recours, si plus aucun administrateur n'entre : `php artisan crm:reset-two-factor email`.
