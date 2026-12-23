<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('travel_requests', function (Blueprint $table) {
            $table->boolean('created_with_quote')->default(false);
        });

        // Les demandes ajoutées par l'équipe reprenaient la source du client et passaient pour des envois du site.
        // Un vrai envoi porte l'identifiant du formulaire, ou vient d'un message converti.
        DB::table('travel_requests')
            ->where('source', 'site')
            ->whereNull('external_uid')
            ->where(fn ($q) => $q->whereNull('notes')->orWhere('notes', 'not like', 'Message du site%'))
            ->whereNotIn('id', DB::table('site_messages')->whereNotNull('travel_request_id')->select('travel_request_id'))
            ->update(['source' => 'autre']);
    }

    public function down(): void
    {
        Schema::table('travel_requests', fn (Blueprint $t) => $t->dropColumn('created_with_quote'));
    }
};
