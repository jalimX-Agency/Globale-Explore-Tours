<?php

return [
    // Chiffre les copies. Gardée aussi hors de Railway : sans elle, aucune copie ne se lit.
    'key' => env('BACKUP_KEY'),
    'keep_days' => 30,
];
