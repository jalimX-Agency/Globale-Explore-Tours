<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->text('two_factor_secret')->nullable(); // chiffré
            $table->text('two_factor_pending')->nullable(); // chiffré : choisi, pas encore confirmé par un code
            $table->timestamp('two_factor_at')->nullable(); // active depuis
            $table->unsignedBigInteger('two_factor_step')->nullable(); // dernier code accepté : il ne sert qu'une fois
            $table->text('recovery_codes')->nullable(); // empreintes seulement
            $table->timestamp('two_factor_due_at')->nullable(); // jusqu'à quand « plus tard » reste possible
        });
        // Un appareil sur lequel la personne a demandé de ne plus taper son code.
        Schema::create('trusted_devices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('token', 64)->unique(); // empreinte
            $table->timestamp('expires_at');
            $table->timestamps();
        });
        Schema::table('personal_access_tokens', function (Blueprint $table) {
            $table->foreignId('trusted_device_id')->nullable()->constrained()->nullOnDelete();
        });
        // Une connexion en cours, entre le mot de passe et la session.
        Schema::create('login_tickets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('trusted_device_id')->nullable()->constrained()->nullOnDelete();
            $table->string('token', 64)->unique(); // empreinte
            $table->string('step', 10); // code, setup, done
            $table->timestamp('expires_at')->index();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('login_tickets');
        Schema::table('personal_access_tokens', fn (Blueprint $table) => $table->dropConstrainedForeignId('trusted_device_id'));
        Schema::dropIfExists('trusted_devices');
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn([
            'two_factor_secret', 'two_factor_pending', 'two_factor_at', 'two_factor_step', 'recovery_codes', 'two_factor_due_at',
        ]));
    }
};
