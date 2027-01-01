<?php

namespace App\Services;

use App\Models\Document;
use App\Models\EmailTemplate;
use App\Models\Quote;
use App\Models\Setting;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/** Les emails types : leurs textes, et les informations du client qui les remplissent (6.8). */
final class EmailTemplates
{
    public const LANGUAGES = ['fr', 'en', 'es'];

    public const VARIABLES = ['prénom', 'voyage', 'départ', 'retour', 'montant', 'date limite', 'référence', 'compte bancaire', 'ce qui manque', 'lien avis'];

    /** Ceux qui demandent un paiement : le client doit y lire où payer. */
    public const PAYMENT = ['acompte', 'solde', 'compte'];

    public const REVIEW_LINK = 'lien_avis';

    /** clé => [nom, quand il sert, groupe] */
    public const ALL = [
        'accuse' => ['Demande bien reçue', 'Dès qu\'une demande arrive du site', 'Avant la vente'],
        'devis' => ['Envoi du devis', 'Quand vous envoyez un devis, avec le PDF joint', 'Avant la vente'],
        'relance' => ['Relance du devis', 'Quand un devis reste 3 jours sans réponse', 'Avant la vente'],
        'acompte' => ['Demande d\'acompte', 'Quand le devis est accepté', 'Pendant le voyage'],
        'voyageurs' => ['Informations des voyageurs', 'Quand il manque un nom, une date ou un passeport', 'Pendant le voyage'],
        'confirme' => ['Voyage confirmé', 'Quand l\'acompte et les voyageurs sont complets', 'Pendant le voyage'],
        'documents' => ['Documents de voyage', 'Avant le départ, avec les billets et les vouchers joints', 'Pendant le voyage'],
        'solde' => ['Rappel du solde', 'Quand le solde approche ou est en retard', 'Pendant le voyage'],
        'compte' => ['Nouveau compte bancaire', 'Quand votre compte change et qu\'un client doit encore payer', 'Pendant le voyage'],
        'merci' => ['Merci et avis', 'Une semaine après le retour', 'Après le voyage'],
    ];

    private const TEXTS = [
        'accuse' => [
            'fr' => ['Votre demande est bien reçue', "Bonjour {prénom},\n\nMerci pour votre demande ({voyage}). Nous vous répondons sous 24 h avec une première proposition."],
            'en' => ['We have received your request', "Hello {prénom},\n\nThank you for your request ({voyage}). We will reply within 24 hours with a first proposal."],
            'es' => ['Hemos recibido su solicitud', "Hola {prénom}:\n\nGracias por su solicitud ({voyage}). Le responderemos en 24 horas con una primera propuesta."],
        ],
        'devis' => [
            'fr' => ['Votre devis : {voyage}', "Bonjour {prénom},\n\nVoici votre devis pour {voyage}, du {départ} au {retour}, pour {montant}.\n\nIl est valable jusqu'au {date limite}."],
            'en' => ['Your quote: {voyage}', "Hello {prénom},\n\nPlease find your quote for {voyage}, from {départ} to {retour}, for {montant}.\n\nIt is valid until {date limite}."],
            'es' => ['Su presupuesto: {voyage}', "Hola {prénom}:\n\nAquí tiene su presupuesto para {voyage}, del {départ} al {retour}, por {montant}.\n\nEs válido hasta el {date limite}."],
        ],
        'relance' => [
            'fr' => ['Votre projet de voyage : {voyage}', "Bonjour {prénom},\n\nAvez-vous pu regarder notre devis pour {voyage} ? Il est valable jusqu'au {date limite}.\n\nSi quelque chose ne convient pas (dates, hôtels, budget), dites-le-nous : nous l'adaptons."],
            'en' => ['Your trip: {voyage}', "Hello {prénom},\n\nHave you had a chance to look at our quote for {voyage}? It is valid until {date limite}.\n\nIf anything does not suit you (dates, hotels, budget), let us know and we will adjust it."],
            'es' => ['Su viaje: {voyage}', "Hola {prénom}:\n\n¿Ha podido ver nuestro presupuesto para {voyage}? Es válido hasta el {date limite}.\n\nSi algo no le conviene (fechas, hoteles, precio), díganoslo y lo adaptamos."],
        ],
        'acompte' => [
            'fr' => ['Votre acompte pour {voyage}', "Bonjour {prénom},\n\nMerci pour votre confiance. Pour réserver votre voyage ({voyage}, départ le {départ}), merci de régler l'acompte de {montant} par virement, avec la référence {référence}, sur ce compte :\n\n{compte bancaire}"],
            'en' => ['Your deposit for {voyage}', "Hello {prénom},\n\nThank you for your trust. To book your trip ({voyage}, departure on {départ}), please pay the deposit of {montant} by bank transfer, with the reference {référence}, to this account:\n\n{compte bancaire}"],
            'es' => ['Su anticipo para {voyage}', "Hola {prénom}:\n\nGracias por su confianza. Para reservar su viaje ({voyage}, salida el {départ}), le rogamos que pague el anticipo de {montant} por transferencia, con la referencia {référence}, a esta cuenta:\n\n{compte bancaire}"],
        ],
        'voyageurs' => [
            'fr' => ['Il nous manque quelques informations', "Bonjour {prénom},\n\nPour préparer votre voyage ({voyage}), il nous manque :\n{ce qui manque}"],
            'en' => ['We need a few details', "Hello {prénom},\n\nTo prepare your trip ({voyage}), we still need:\n{ce qui manque}"],
            'es' => ['Nos faltan algunos datos', "Hola {prénom}:\n\nPara preparar su viaje ({voyage}), nos falta:\n{ce qui manque}"],
        ],
        'confirme' => [
            'fr' => ['Votre voyage est confirmé', "Bonjour {prénom},\n\nVotre voyage est confirmé : {voyage}, du {départ} au {retour}.\n\nLe solde est à régler avant le {date limite}."],
            'en' => ['Your trip is confirmed', "Hello {prénom},\n\nYour trip is confirmed: {voyage}, from {départ} to {retour}.\n\nThe balance is due before {date limite}."],
            'es' => ['Su viaje está confirmado', "Hola {prénom}:\n\nSu viaje está confirmado: {voyage}, del {départ} al {retour}.\n\nEl saldo debe pagarse antes del {date limite}."],
        ],
        'solde' => [
            'fr' => ['Solde de votre voyage : {voyage}', "Bonjour {prénom},\n\nVotre départ approche : le {départ}. Il reste {montant} à régler pour votre voyage ({voyage}). Date prévue : le {date limite}.\n\nMerci de faire le virement avec la référence {référence}, sur ce compte :\n\n{compte bancaire}\n\nS'il est déjà parti, ne tenez pas compte de ce message."],
            'en' => ['Balance for your trip: {voyage}', "Hello {prénom},\n\nYour departure is coming up on {départ}. There is {montant} left to pay for your trip ({voyage}). Due date: {date limite}.\n\nPlease make the transfer with the reference {référence}, to this account:\n\n{compte bancaire}\n\nIf it has already been sent, please ignore this message."],
            'es' => ['Saldo de su viaje: {voyage}', "Hola {prénom}:\n\nSu salida se acerca: el {départ}. Quedan {montant} por pagar de su viaje ({voyage}). Fecha prevista: {date limite}.\n\nHaga la transferencia con la referencia {référence}, a esta cuenta:\n\n{compte bancaire}\n\nSi ya la ha hecho, ignore este mensaje."],
        ],
        'documents' => [
            'fr' => ['Vos documents de voyage : {voyage}', "Bonjour {prénom},\n\nVotre départ approche. Vous trouverez en pièces jointes vos documents pour {voyage}, du {départ} au {retour}.\n\nGardez-les sur votre téléphone et imprimez les billets. Vérifiez aussi que les noms sont écrits comme sur vos passeports.\n\nUne question ? Répondez simplement à ce message."],
            'en' => ['Your travel documents: {voyage}', "Hello {prénom},\n\nYour departure is coming up. Please find attached your documents for {voyage}, from {départ} to {retour}.\n\nKeep them on your phone and print the tickets. Please also check that the names are written as on your passports.\n\nAny questions? Simply reply to this message."],
            'es' => ['Sus documentos de viaje: {voyage}', "Hola {prénom}:\n\nSu salida se acerca. Adjuntamos sus documentos para {voyage}, del {départ} al {retour}.\n\nGuárdelos en su teléfono e imprima los billetes. Compruebe también que los nombres estén escritos como en sus pasaportes.\n\n¿Alguna pregunta? Responda simplemente a este mensaje."],
        ],
        'compte' => [
            'fr' => ['Notre compte bancaire a changé', "Bonjour {prénom},\n\nNotre compte bancaire a changé. Pour votre voyage ({voyage}), merci de faire vos prochains virements sur ce compte, avec la référence {référence} :\n\n{compte bancaire}\n\nN'utilisez plus l'ancien compte. Si un virement est déjà parti, dites-le-nous.\n\nPour vérifier ce changement avant de payer, appelez-nous au numéro indiqué sur notre site."],
            'en' => ['Our bank account has changed', "Hello {prénom},\n\nOur bank account has changed. For your trip ({voyage}), please make your next transfers to this account, with the reference {référence}:\n\n{compte bancaire}\n\nPlease stop using the previous account. If a transfer has already been sent, let us know.\n\nTo check this change before paying, call us on the number shown on our website."],
            'es' => ['Nuestra cuenta bancaria ha cambiado', "Hola {prénom}:\n\nNuestra cuenta bancaria ha cambiado. Para su viaje ({voyage}), haga sus próximas transferencias a esta cuenta, con la referencia {référence}:\n\n{compte bancaire}\n\nNo utilice más la cuenta anterior. Si ya ha enviado una transferencia, díganoslo.\n\nPara comprobar este cambio antes de pagar, llámenos al número que aparece en nuestro sitio web."],
        ],
        'merci' => [
            'fr' => ['Merci d\'avoir voyagé avec nous', "Bonjour {prénom},\n\nNous espérons que votre voyage ({voyage}) s'est bien passé.\n\nVotre avis aide d'autres voyageurs à nous trouver : {lien avis}"],
            'en' => ['Thank you for travelling with us', "Hello {prénom},\n\nWe hope you enjoyed your trip ({voyage}).\n\nYour review helps other travellers find us: {lien avis}"],
            'es' => ['Gracias por viajar con nosotros', "Hola {prénom}:\n\nEsperamos que su viaje ({voyage}) haya ido bien.\n\nSu opinión ayuda a otros viajeros a encontrarnos: {lien avis}"],
        ],
    ];

    /** Un voyage sans nom reste une phrase correcte. */
    private const SOME_TRIP = ['fr' => 'votre prochain voyage', 'en' => 'your next trip', 'es' => 'su próximo viaje'];

    private const NEEDS = [
        'fr' => ['Voyageur', 'nom et prénom comme sur le passeport', 'date de naissance', 'une photo de la page d\'identité du passeport', 'un passeport renouvelé (l\'actuel expire le %s)', ' : '],
        'en' => ['Traveller', 'full name as on the passport', 'date of birth', 'a photo of the passport identity page', 'a renewed passport (the current one expires on %s)', ': '],
        'es' => ['Viajero', 'nombre completo como en el pasaporte', 'fecha de nacimiento', 'una foto de la página de identidad del pasaporte', 'un pasaporte renovado (el actual caduca el %s)', ': '],
    ];

    /** Tous les modèles, avec leur texte actuel et celui d'origine. */
    public static function all(): array
    {
        $saved = EmailTemplate::all()->groupBy('key');
        $names = User::query()->whereIn('id', $saved->flatten()->pluck('updated_by')->filter()->unique())->pluck('name', 'id');

        return collect(self::ALL)->map(function (array $about, string $key) use ($saved, $names) {
            $rows = $saved->get($key, collect())->keyBy('language');
            $last = $rows->sortByDesc('updated_at')->first();

            return [
                'key' => $key, 'name' => $about[0], 'when' => $about[1], 'group' => $about[2], 'automatic' => $key === 'accuse',
                'texts' => self::shape(fn ($l) => $rows->has($l) ? [$rows[$l]->subject, $rows[$l]->body] : self::TEXTS[$key][$l]),
                'originals' => self::shape(fn ($l) => self::TEXTS[$key][$l]),
                'updated_at' => $last?->updated_at?->toIso8601String(),
                'updated_by' => $names[$last?->updated_by] ?? null,
            ];
        })->values()->all();
    }

    private static function shape(callable $text): array
    {
        return collect(self::LANGUAGES)->mapWithKeys(function ($l) use ($text) {
            [$subject, $body] = $text($l);

            return [$l => ['subject' => $subject, 'body' => $body]];
        })->all();
    }

    /** Les emails de paiement dont le texte modifié n'affiche plus le compte, dans une langue au moins. @return list<array{key: string, name: string}> */
    public static function withoutAccount(): array
    {
        return EmailTemplate::query()->whereIn('key', self::PAYMENT)->get()->reject(fn ($t) => str_contains($t->body, '{compte bancaire}'))
            ->pluck('key')->unique()->map(fn ($key) => ['key' => $key, 'name' => self::ALL[$key][0]])->values()->all();
    }

    /** @return string[] ce qui est écrit entre accolades et n'existe pas */
    public static function unknownVariables(string $text): array
    {
        preg_match_all('/\{([^{}]*)\}/u', $text, $found);

        return array_values(array_diff($found[1], self::VARIABLES));
    }

    /** Un texte remis à l'identique de l'original n'est plus gardé : il suivra l'original. */
    public static function save(string $key, array $texts, int $userId): void
    {
        DB::transaction(function () use ($key, $texts, $userId) {
            foreach (self::LANGUAGES as $l) {
                ['subject' => $subject, 'body' => $body] = $texts[$l];
                if ([$subject, $body] === self::TEXTS[$key][$l]) {
                    EmailTemplate::query()->where(['key' => $key, 'language' => $l])->delete();

                    continue;
                }
                $row = EmailTemplate::firstOrNew(['key' => $key, 'language' => $l]);
                $row->fill(['subject' => $subject, 'body' => $body]);
                if ($row->isDirty()) {
                    $row->fill(['updated_by' => $userId])->save();
                }
            }
        });
    }

    /**
     * Les modèles demandés, remplis dans chaque langue.
     *
     * @param  array<string, callable(string): array<string, string|null>>  $values  par modèle, ses informations dans une langue
     * @return array<string, array<string, array{subject: string, message: string}>>
     */
    public static function filled(array $values): array
    {
        $saved = EmailTemplate::query()->whereIn('key', array_keys($values))->get()->keyBy(fn ($t) => $t->key.$t->language);
        $out = [];
        foreach ($values as $key => $valuesIn) {
            foreach (self::LANGUAGES as $l) {
                $row = $saved->get($key.$l);
                [$subject, $body] = $row ? [$row->subject, $row->body] : self::TEXTS[$key][$l];
                $known = $valuesIn($l) + ['voyage' => null];
                $known['voyage'] = $known['voyage'] ?: self::SOME_TRIP[$l];
                $out[$key][$l] = ['subject' => self::fill($subject, $known), 'message' => self::fill($body, $known)];
            }
        }

        return $out;
    }

    /** Une information que le CRM n'a pas reste entre crochets : la personne la voit et la complète avant d'envoyer. */
    private static function fill(string $text, array $values): string
    {
        // « false » : ce paragraphe n'a pas lieu d'être pour ce client.
        $paragraphs = array_filter(explode("\n\n", $text), function (string $p) use ($values) {
            foreach ($values as $name => $value) {
                if ($value === false && str_contains($p, '{'.$name.'}')) {
                    return false;
                }
            }

            return true;
        });

        return preg_replace_callback('/\{([^{}]+)\}/u', fn ($m) => ($values[$m[1]] ?? null) ?: '['.$m[1].']', implode("\n\n", $paragraphs));
    }

    /** Les informations d'un devis. */
    public static function quoteValues(Quote $q): callable
    {
        $c = $q->travelRequest->contact;
        $account = BankAccount::current();

        return fn (string $l) => [
            'prénom' => self::firstName($c),
            'voyage' => $q->destination ?: $q->subject,
            'départ' => Wording::date($q->departure_on, $l),
            'retour' => Wording::date($q->return_on, $l),
            'montant' => Wording::money($q->total_cents, $l),
            'date limite' => Wording::date($q->validUntil(), $l),
            'référence' => $q->reference,
            'compte bancaire' => BankAccount::forClient($account, $l),
        ];
    }

    /** Les informations d'un dossier ; le montant et la date dépendent de ce que l'email demande. */
    public static function tripValues(TripFile $f, string $template): callable
    {
        $schedule = $f->schedule();
        $rest = $f->balanceCents();
        $account = BankAccount::current();
        $amount = $template === 'acompte' ? max(0, $schedule['deposit_cents'] - $f->paid_cents) : $rest;

        return fn (string $l) => [
            'prénom' => self::firstName($f->contact),
            'voyage' => $f->circuit,
            'départ' => Wording::date($f->departure_on, $l),
            'retour' => Wording::date($f->return_on, $l),
            'montant' => Wording::money($amount, $l),
            // Tout est payé : la phrase sur le solde n'a plus lieu d'être.
            'date limite' => $template === 'confirme' && $rest === 0 ? false : Wording::date($schedule['balance_due_on'] ?? today(), $l),
            'référence' => $f->reference,
            'compte bancaire' => BankAccount::forClient($account, $l),
            'ce qui manque' => self::missingFromTravelers($f, $l),
            'lien avis' => $template === 'merci' ? Setting::read(self::REVIEW_LINK) : null,
        ];
    }

    /** Ce qu'il faut demander, voyageur par voyageur. Vide quand tout est là. */
    public static function missingFromTravelers(TripFile $f, string $language = 'fr'): string
    {
        [$who, $name, $birth, $photo, $renew, $colon] = self::NEEDS[$language];
        $received = $f->documents->where('type', Document::PASSPORT)->pluck('traveler_id')
            // Déjà sur la fiche du client : on ne le redemande pas.
            ->concat($f->onRecord()->pluck('for'))->filter();

        return $f->travelers->values()->map(function ($t, int $i) use ($f, $language, $who, $name, $birth, $photo, $renew, $colon, $received) {
            $needs = array_filter([
                blank($t->first_name) || blank($t->last_name) ? $name : null,
                $t->birth_date ? null : $birth,
                match (true) {
                    $t->passportExpiresSoon($f->return_on) => sprintf($renew, Wording::date($t->passport_expires_on, $language)),
                    // La date se lit sur la copie ; si on la connaît déjà, la photo n'est plus utile.
                    $t->passport_expires_on === null && ! $received->contains($t->id) => $photo,
                    default => null,
                },
            ]);

            return $needs ? '- '.($t->name() ?: $who.' '.($i + 1)).$colon.implode(', ', $needs) : null;
        })->filter()->implode("\n");
    }

    public static function firstName($contact): string
    {
        return $contact->first_name ?: trim($contact->civility.' '.$contact->last_name);
    }
}
