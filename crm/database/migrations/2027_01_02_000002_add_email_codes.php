<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Vide, avec une double vérification active : l'application, seul choix jusqu'ici.
        Schema::table('users', fn (Blueprint $table) => $table->string('two_factor_method', 10)->nullable());
        // Le code envoyé pour cette connexion, et pour elle seule.
        Schema::table('login_tickets', function (Blueprint $table) {
            $table->string('email_code', 64)->nullable(); // empreinte, avec la clé de l'application
            $table->timestamp('email_code_sent_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('login_tickets', fn (Blueprint $table) => $table->dropColumn(['email_code', 'email_code_sent_at']));
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('two_factor_method'));
    }
};
