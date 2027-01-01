<?php

namespace App\Services;

use App\Enums\QuoteStatus;
use App\Models\Quote;
use Dompdf\Dompdf;
use Dompdf\Options;

final class QuotePdf
{
    public static function filename(Quote $quote): string
    {
        return $quote->reference.($quote->version > 1 ? '-V'.$quote->version : '').'.pdf';
    }

    /** « 2 900,00 € », sans l'espace fine que les polices du PDF n'ont pas. */
    public static function euros(int $cents): string
    {
        return number_format($cents / 100, 2, ',', "\u{A0}")."\u{A0}€";
    }

    public static function render(Quote $quote): string
    {
        $contact = $quote->travelRequest->contact;
        $draft = $quote->status === QuoteStatus::Draft;

        return self::print(view('quote-pdf', [
            'quote' => $quote,
            'agency' => config('agency'),
            'account' => BankAccount::current(),
            'logo' => 'data:image/jpeg;base64,'.base64_encode(file_get_contents(resource_path('quote/logo.jpg'))),
            'client' => $draft ? $contact->fullName() : $quote->client_name,
            'details' => $draft ? $contact->printedDetails() : $quote->client_address,
            'program' => array_values(array_filter(array_map('trim', preg_split('/\R/u', (string) $quote->program)))),
            // La première ligne est le séjour lui-même ; une ligne sans prix n'est pas imprimée.
            'main' => $quote->lines->first(),
            'extras' => $quote->lines->slice(1)->filter(fn ($l) => $l->totalCents() !== 0),
            'schedule' => $quote->schedule(),
            'vat' => $quote->vatIncluded(),
        ])->render(), 'Devis '.$quote->reference);
    }

    /** Une page en PDF, quelle qu'elle soit. */
    public static function print(string $html, string $title): string
    {
        $options = new Options;
        $options->setIsRemoteEnabled(false); // le texte saisi ne peut faire charger aucune ressource
        $options->setIsPhpEnabled(false);
        $options->setDefaultFont('Helvetica');
        $options->setFontCache(storage_path('framework/cache'));
        $options->setTempDir(sys_get_temp_dir());

        $pdf = new Dompdf($options);
        $pdf->setPaper('A4');
        $pdf->loadHtml($html, 'UTF-8');
        $pdf->render();
        $pdf->addInfo('Title', $title);

        return $pdf->output();
    }
}
