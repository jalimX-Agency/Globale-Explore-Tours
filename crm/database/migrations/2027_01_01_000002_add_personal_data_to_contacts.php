<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('contacts', function (Blueprint $table) {
            $table->timestamp('opted_out_at')->nullable(); // le jour du refus des offres
            $table->timestamp('erasure_asked_at')->nullable(); // demandé, pas encore possible
            $table->date('keep_until')->nullable(); // gardée un an de plus, avec une raison dans le journal
            $table->timestamp('anonymized_at')->nullable()->index(); // plus personne derrière cette fiche
        });
    }

    public function down(): void
    {
        Schema::table('contacts', fn (Blueprint $table) => $table->dropColumn(['opted_out_at', 'erasure_asked_at', 'keep_until', 'anonymized_at']));
    }
};
