<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('quotes', function (Blueprint $table) {
            $table->text('program')->nullable();
            $table->unsignedSmallInteger('validity_days')->default(7);
            $table->timestamp('closed_at')->nullable(); // accepté ou refusé
            $table->string('refusal_reason')->nullable();
            // Le destinataire tel qu'imprimé : corriger la fiche ensuite ne change pas un devis envoyé.
            $table->string('client_name')->nullable();
            $table->text('client_address')->nullable();
        });
        Schema::table('quote_lines', function (Blueprint $table) {
            $table->unsignedSmallInteger('vat_rate')->default(0); // en %, incluse dans le prix
        });
    }

    public function down(): void
    {
        Schema::table('quotes', fn (Blueprint $t) => $t->dropColumn(['program', 'validity_days', 'closed_at', 'refusal_reason', 'client_name', 'client_address']));
        Schema::table('quote_lines', fn (Blueprint $t) => $t->dropColumn('vat_rate'));
    }
};
