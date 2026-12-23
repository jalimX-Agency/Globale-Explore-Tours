<?php

// L'agence telle qu'imprimée sur les devis (modèle GET).
return [
    'name' => 'Globale Explore Tours',
    'phone' => '+33 6 67 58 64 62',
    'email' => 'contact@globaleexploretours.com',
    'address' => '5 avenue du Sénateur Girard, 59300 Valenciennes',
    'siret' => '998 961 999 00013',
    'ape' => '79.12Z',
    'siren' => '998 961 999',
    'capital' => '14 000 €',
    'rcs' => 'Valenciennes',
    'terms_url' => 'https://www.globaleexploretours.com/fr/conditions-de-reservation',

    // Coordonnées bancaires : dans les variables de Railway, jamais dans le code. Vides, la ligne n'est pas imprimée.
    'iban' => env('QUOTE_IBAN'),
    'bic' => env('QUOTE_BIC'),
];
