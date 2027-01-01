<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Données de {{ $name }}</title>
<style>
    @page { margin: 18mm; }
    body { font-family: Helvetica, "DejaVu Sans", sans-serif; font-size: 10pt; line-height: 1.45; color: #111; margin: 0; }
    h1 { font-size: 19pt; margin: 0 0 4pt; }
    h2 { font-size: 13pt; margin: 18pt 0 6pt; page-break-after: avoid; }
    p { margin: 0 0 6pt; }
    table { width: 100%; border-collapse: collapse; }
    td { vertical-align: top; padding: 3pt 8pt 3pt 0; }
    td.k { width: 34%; color: #555; }
    .item { border-top: 1px solid #ccc; padding: 6pt 0; page-break-inside: avoid; }
    .muted { color: #555; }
</style>
</head>
<body>
@php
    $show = fn ($v, $type) => match ($type) {
        'date' => \App\Services\Wording::date($v),
        'money' => \App\Services\QuotePdf::euros((int) $v),
        default => $v,
    };
@endphp
<h1>Données de {{ $name }}</h1>
<p class="muted">{{ $agency['name'] }}, {{ $agency['address'] }}. Copie faite le {{ now()->format('d/m/Y') }}.</p>
@foreach ($sheets as $sheet)
<h2>{{ $sheet['name'] }}</h2>
@if ($sheet['key'] === 'identite')
<table>
@foreach ($sheet['rows'] as [$label, $value])
<tr><td class="k">{{ $label }}</td><td>{!! nl2br(e($value)) !!}</td></tr>
@endforeach
</table>
@else
@foreach ($sheet['rows'] as $row)
<div class="item"><table>
@foreach ($sheet['columns'] as $i => [$label, $type])
@if (filled($row[$i]))
<tr><td class="k">{{ $label }}</td><td>{!! nl2br(e($show($row[$i], $type))) !!}</td></tr>
@endif
@endforeach
</table></div>
@endforeach
@endif
@endforeach
@if ($documents)
<h2>Documents joints</h2>
@foreach ($documents as $d)
<p>{{ $d['name'] }}</p>
@endforeach
@endif
<h2>Comment ces données sont utilisées</h2>
<p><b>Pourquoi.</b> Répondre à vos demandes, organiser vos voyages et tenir nos comptes. Les offres et la newsletter s'arrêtent dès que vous le demandez.</p>
<p><b>Qui les voit.</b> L'équipe de {{ $agency['name'] }}, et pour un voyage vendu les prestataires qui l'organisent (hôtels, compagnies, agences sur place), pour ce qui leur est utile. Certains sont hors de l'Union européenne, dans le pays du voyage.</p>
<p><b>Combien de temps.</b> {{ $durations['prospect'] }} ans après notre dernier échange, ou {{ $durations['client'] }} ans après le retour de votre dernier voyage. Les passeports sont effacés 6 mois après le retour. Les factures sont gardées 10 ans, comme la loi l'oblige.</p>
<p><b>Vos droits.</b> Vous pouvez faire corriger ou effacer ces données, limiter leur usage ou refuser nos offres : écrivez à {{ $agency['email'] }}. Vous pouvez aussi vous adresser à la CNIL (cnil.fr).</p>
<p class="muted">Cette copie ne contient pas les passeports des autres voyageurs : ils leur appartiennent.</p>
</body>
</html>
