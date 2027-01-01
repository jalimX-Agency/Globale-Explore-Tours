<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Fiche de secours du CRM</title>
<style>
    @page { margin: 18mm; }
    body { font-family: Helvetica, "DejaVu Sans", sans-serif; font-size: 10.5pt; line-height: 1.45; color: #111; margin: 0; }
    h1 { font-size: 20pt; margin: 0 0 4pt; }
    h2 { font-size: 13pt; margin: 18pt 0 6pt; }
    p { margin: 0 0 6pt; }
    ol, ul { margin: 0; padding-left: 18pt; }
    li { margin-bottom: 6pt; }
    code { font-family: Courier, monospace; font-size: 9.5pt; background: #f2f0ee; padding: 1pt 3pt; }
    .box { border: 1px solid #bbb; border-radius: 5pt; padding: 8pt 10pt; margin: 10pt 0; }
    .whole { page-break-inside: avoid; }
    .muted { color: #555; }
</style>
</head>
<body>
<h1>Fiche de secours du CRM</h1>
<p class="muted">Globale Explore Tours. Fiche faite le {{ now()->format('d/m/Y') }}. Elle ne contient aucun mot de passe.</p>
<div class="box"><b>À utiliser quand le CRM ne s'ouvre plus du tout.</b> S'il s'ouvre, passez par Réglages, puis Sauvegardes : c'est plus simple et sans risque. Le site public, lui, continue de marcher et garde les demandes de vos clients.</div>

<h2>Ce qu'il vous faut</h2>
<ul>
    <li><b>La clé de secours</b> (<code>BACKUP_KEY</code>), que vous gardez dans un gestionnaire de mots de passe et sur papier. Sans elle, personne ne peut lire les copies.</li>
    <li>Votre accès à <b>Railway</b> (l'hébergeur du CRM), à <b>Cloudflare</b> (les copies et les documents) et à <b>Vercel</b> (le site).</li>
    <li>Une personne à l'aise avec ces outils. Comptez de 1 à 3 heures.</li>
</ul>

<h2>1. Vérifier que c'est vraiment nécessaire</h2>
<ol>
    <li>Dans Railway, ouvrez le service du CRM, puis « Deployments ». Si le dernier déploiement est en erreur, relancez l'avant-dernier avec « Redeploy ». Souvent, cela suffit.</li>
    <li>Regardez aussi si la base PostgreSQL est arrêtée, et relancez-la. Vos données y sont encore.</li>
</ol>

<h2>2. Refaire un CRM vide</h2>
<ol>
    <li>Dans Railway, créez un projet en Europe avec une base PostgreSQL et un service relié au dépôt GitHub du site, dossier <code>crm</code>.</li>
    <li>Reprenez les variables de l'ancien service. Il faut au moins <code>APP_KEY</code>, <code>APP_ENV</code>, <code>DB_CONNECTION</code>, <code>DATABASE_URL</code>, <code>CACHE_STORE</code>, <code>CRM_INTAKE_KEY</code>, les quatre <code>DOCUMENTS_</code>, les quatre <code>BACKUPS_</code> et <code>BACKUP_KEY</code>. L'ancienne <code>APP_KEY</code> est perdue ? L'étape 3 vous la redonne.</li>
    <li>Attendez que le service soit en ligne.</li>
</ol>

<h2>3. Remettre les données</h2>
<ol>
    <li>Ouvrez une console sur le service (« Railway SSH » dans le menu du service).</li>
    <li>Tapez <code>php artisan crm:restore</code>. La liste des copies s'affiche et la dernière est choisie. Pour une autre : <code>php artisan crm:restore --copy=12</code>.</li>
    <li>Si la commande vous donne une <code>APP_KEY</code>, mettez-la dans les variables, attendez le redémarrage et recommencez.</li>
    <li>Répondez <code>yes</code>. Les clients, les dossiers, les documents et les comptes reviennent.</li>
    <li>La copie ne sait pas ce qui s'est passé après elle. Si des personnes ont fait effacer leurs données depuis, effacez-les de nouveau : vos réponses envoyées par email en gardent la liste.</li>
</ol>
<p>L'espace des copies est perdu aussi ? Déposez un fichier <code>.tar</code> téléchargé depuis le CRM sur le service, puis : <code>php artisan crm:restore --file=chemin/du/fichier.tar</code>.</p>

<div class="whole">
<h2>4. Rebrancher le site</h2>
<ol>
    <li>Si l'adresse du CRM a changé, redonnez-lui l'ancienne ({{ $api }}) dans Railway, ou changez <code>CRM_API_URL</code> dans Vercel, puis redéployez le site.</li>
    <li>Connectez-vous avec votre mot de passe habituel. Comparez le nombre de clients et de dossiers avec ce que la commande a affiché.</li>
    <li>Les demandes reçues pendant la panne attendent sur le site. Ouvrez la page Demandes et envoyez-les au CRM avec le bouton affiché.</li>
</ol>
</div>
@if ($bucket)
<p class="muted">Espace des copies dans Cloudflare R2 : {{ $bucket }}.</p>
@endif
</body>
</html>
