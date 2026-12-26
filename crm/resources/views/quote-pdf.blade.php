@php
    $eur = fn (int $c) => \App\Services\QuotePdf::euros($c);
    $d = fn ($date) => \Illuminate\Support\Carbon::parse($date)->format('d/m/Y');
@endphp
<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Devis {{ $quote->reference }}</title>
<style>
    @page { margin: 12mm 12mm 34mm; }
    body { font-family: Helvetica, "DejaVu Sans", sans-serif; font-size: 10pt; line-height: 1.35; color: #111; margin: 0; }
    table { width: 100%; border-collapse: collapse; }
    td { vertical-align: top; padding: 0; }
    .name { font-size: 13pt; font-weight: bold; margin-top: 4pt; }
    .number { font-size: 14pt; font-weight: bold; margin-bottom: 6pt; }
    .client { margin-top: 26pt; font-size: 10.5pt; }
    .client b { font-size: 13pt; }
    .bar { background: #c00; border-radius: 6pt; }
    .bar td { color: #fff; font-weight: bold; padding: 5pt 12pt; }
    .r { text-align: right; white-space: nowrap; }
    .body { margin: 0 8pt; border-bottom: 1px solid #111; }
    .body td { padding: 3pt 0; color: #2b3a63; }
    .body .amount { width: 78pt; border-left: 1px solid #111; text-align: right; font-weight: bold; color: #111; white-space: nowrap; }
    .body ul { margin: 0; padding-left: 16pt; }
    .body .item td { padding: 0; }
    .terms { margin-top: 12pt; page-break-inside: avoid; }
    .terms td { font-weight: bold; color: #2b3a63; font-size: 9pt; line-height: 1.5; }
    .legal { position: fixed; bottom: -26mm; left: 0; right: 0; text-align: center; font-size: 8pt; font-weight: bold; line-height: 1.4; }
    .legal a { color: #111; }
</style>
</head>
<body>
<div class="legal">
    {{ $agency['name'] }} - SASU au capital de {{ $agency['capital'] }}<br>
    RCS {{ $agency['rcs'] }} - Siren n°{{ $agency['siren'] }}<br>
    {{ $agency['address'] }}<br>
    CGV consultables <a href="{{ $agency['terms_url'] }}">ici</a>
</div>

<table>
    <tr>
        <td>
            <img src="{{ $logo }}" width="86" alt="">
            <div class="name">{{ mb_strtoupper($agency['name']) }}</div>
            {{ $agency['phone'] }}<br>
            {{ $agency['email'] }}<br>
            {{ $agency['address'] }}<br><br>
            N° Siret : {{ $agency['siret'] }} - APE : {{ $agency['ape'] }}
        </td>
        <td style="text-align: right">
            <div class="number">DEVIS N°{{ $quote->reference }}{{ $quote->version > 1 ? ' - V'.$quote->version : '' }}</div>
            <b>Date d'émission : {{ $d($quote->issuedOn()) }}</b><br>
            <b>Validité du devis : {{ $quote->validity_days }} jour{{ $quote->validity_days > 1 ? 's' : '' }}</b>
            <div class="client">
                <b>{{ $client }}</b><br>
                {!! nl2br(e((string) $details)) !!}
            </div>
        </td>
    </tr>
</table>

<div class="bar" style="margin-top: 14pt">
    <table><tr><td>DÉSIGNATION</td><td class="r">MONTANT</td></tr></table>
</div>

<div class="body">
<table>
    <tr><td style="padding-top: 10pt"><b>{{ $quote->subject }}</b></td><td class="amount"></td></tr>
    <tr>
        <td>
            @if ($quote->departure_on && $quote->return_on)<u>Du {{ $d($quote->departure_on) }} au {{ $d($quote->return_on) }}</u>@endif
            @if ($quote->travelers_count){{ $quote->departure_on && $quote->return_on ? ' : ' : '' }}{{ $quote->travelers_count }} voyageur{{ $quote->travelers_count > 1 ? 's' : '' }}@endif
        </td>
        <td class="amount">{{ $main ? $eur($main->totalCents()) : '' }}</td>
    </tr>
    @foreach ($program as $item)
        <tr class="item"><td><ul><li>{{ $item }}</li></ul></td><td class="amount"></td></tr>
    @endforeach
    <tr><td style="height: {{ max(8, 150 - 15 * count($program)) }}pt"></td><td class="amount"></td></tr>
    @foreach ($extras as $line)
        <tr><td><b>{{ $line->label }}{{ $line->quantity > 1 ? ' × '.$line->quantity : '' }}</b></td><td class="amount">{{ $eur($line->totalCents()) }}</td></tr>
    @endforeach
    @foreach ($vat as $rate => $cents)
        <tr><td><b>Dont TVA {{ $rate }} %</b></td><td class="amount">{{ $eur($cents) }}</td></tr>
    @endforeach
    <tr><td style="height: 6pt"></td><td class="amount"></td></tr>
</table>
</div>

<table style="margin-top: 10pt; page-break-inside: avoid">
    <tr><td style="width: 50%"></td><td>
        <div class="bar"><table><tr><td>TOTAL</td><td class="r">{{ $eur($quote->total_cents) }}</td></tr></table></div>
    </td></tr>
</table>

<table class="terms">
    <tr>
        <td>
            Moyen de paiement : Virement bancaire<br>
            @if ($schedule && $schedule['balance_due_on'])
                Acompte de {{ \App\Models\Quote::DEPOSIT_PERCENT }} % à la réservation : {{ $eur($schedule['deposit_cents']) }}<br>
                Solde au plus tard le {{ $d($schedule['balance_due_on']) }} : {{ $eur($schedule['balance_cents']) }}<br>
            @elseif ($schedule)
                Montant total à régler dès maintenant : {{ $eur($schedule['deposit_cents']) }}<br>
            @endif
            @if ($account)
                @if ($account['holder'] !== $agency['name'])Titulaire : {{ $account['holder'] }}<br>@endif
                IBAN : {{ \App\Services\BankAccount::spaced($account['iban']) }}@if ($account['bic']) - BIC : {{ $account['bic'] }}@endif
            @endif
        </td>
        <td style="width: 38%">Bon pour accord - Date et signature client :</td>
    </tr>
</table>
</body>
</html>
