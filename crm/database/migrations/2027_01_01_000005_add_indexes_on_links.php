<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** PostgreSQL n'indexe pas de lui-même les liens entre tables : sans eux, compter les voyageurs d'un dossier lit toute la table. */
return new class extends Migration
{
    private const LINKS = [
        'travel_requests' => ['contact_id'],
        'quotes' => ['travel_request_id'],
        'quote_lines' => ['quote_id'],
        'trip_files' => ['contact_id', 'travel_request_id', 'quote_id'],
        'travelers' => ['trip_file_id'],
        'trip_payments' => ['trip_file_id'],
        'documents' => ['trip_file_id'],
        'exchanges' => ['trip_file_id', 'travel_request_id'],
    ];

    public function up(): void
    {
        foreach (self::LINKS as $table => $columns) {
            $known = array_map(fn ($i) => $i['columns'][0], Schema::getIndexes($table));
            Schema::table($table, function (Blueprint $t) use ($columns, $known) {
                foreach (array_diff($columns, $known) as $c) {
                    $t->index($c);
                }
            });
        }
    }

    public function down(): void
    {
        foreach (self::LINKS as $table => $columns) {
            $names = array_column(Schema::getIndexes($table), 'name');
            foreach ($columns as $c) {
                if (in_array($name = "{$table}_{$c}_index", $names, true)) {
                    Schema::table($table, fn (Blueprint $t) => $t->dropIndex($name));
                }
            }
        }
    }
};
