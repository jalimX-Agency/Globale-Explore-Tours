<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Registre des données personnelles</title>
<style>
    @page { margin: 16mm; }
    body { font-family: Helvetica, "DejaVu Sans", sans-serif; font-size: 9.5pt; line-height: 1.4; color: #111; margin: 0; }
    h1 { font-size: 19pt; margin: 0 0 4pt; }
    h2 { font-size: 13pt; margin: 18pt 0 6pt; page-break-after: avoid; }
    p { margin: 0 0 6pt; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th { text-align: left; font-size: 8pt; color: #555; padding: 4pt 8pt 4pt 0; border-bottom: 1px solid #111; }
    td { vertical-align: top; padding: 6pt 8pt 6pt 0; border-bottom: 1px solid #ccc; }
    tr { page-break-inside: avoid; }
    .muted { color: #555; }
    .missing { font-weight: bold; }
</style>
</head>
<body>
<h1>Registre des données personnelles</h1>
<p>{{ $agency['name'] }}, {{ $agency['address'] }}. SIRET {{ $agency['siret'] }}. Contact : {{ $agency['email'] }}.</p>
<p class="muted">État au {{ now()->format('d/m/Y') }}. Article 30 du RGPD.</p>

<h2>Ce que nous gardons</h2>
<table>
<thead><tr><th style="width:22%">Activité</th><th style="width:30%">Données</th><th style="width:22%">Pourquoi nous en avons le droit</th><th>Combien de temps</th></tr></thead>
<tbody>
@foreach ($kept as $k)
<tr><td><b>{{ $k['name'] }}</b><br>{{ $k['why'] }}</td><td>{{ $k['data'] }}</td><td>{{ $k['basis'] }}</td><td>{{ $k['time'] }}</td></tr>
@endforeach
</tbody>
</table>

<h2>Prestataires qui gardent des données</h2>
<table>
<thead><tr><th style="width:28%">Prestataire</th><th style="width:30%">Données</th><th style="width:21%">Pays</th><th>Accord de traitement</th></tr></thead>
<tbody>
@foreach ($companies as $c)
<tr><td><b>{{ $c['name'] }}</b><br>{{ $c['role'] }}</td><td>{{ $c['data'] }}</td>
<td>@if ($c['country']){{ $c['country'] }}@else<span class="missing">À noter</span>@endif</td>
<td>@if ($c['agreed_on'])Signé le {{ \Illuminate\Support\Carbon::parse($c['agreed_on'])->format('d/m/Y') }}@else<span class="missing">À vérifier</span>@endif</td></tr>
@endforeach
</tbody>
</table>

<h2>Qui voit ces données</h2>
<p>L'équipe de {{ $agency['name'] }}. Un apporteur ne voit que ses propres clients. Pour un voyage vendu, les prestataires qui l'organisent (hôtels, compagnies, agences sur place) reçoivent ce qui leur est utile ; certains sont hors de l'Union européenne, dans le pays du voyage.</p>

<h2>Comment elles sont protégées</h2>
<p>Chaque personne a son propre compte, avec des droits selon son rôle, et peut ajouter une double vérification. Les documents des clients sont chiffrés. Ouvrir un passeport, exporter ou supprimer des données est noté dans un journal.</p>
</body>
</html>
