<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('newsletter_subscribers', function (Blueprint $table) {
            $table->id();
            $table->string('email')->unique(); // en minuscules
            $table->string('language', 2)->default('fr');
            $table->string('token', 64)->unique(); // dans les liens de nos emails : seul le titulaire de la boîte le connaît
            $table->string('consent_text')->nullable(); // ce que la personne avait sous les yeux
            $table->timestamp('asked_at');
            $table->timestamp('mailed_at')->nullable();
            $table->timestamp('confirmed_at')->nullable();
            $table->timestamp('unsubscribed_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('newsletter_subscribers');
    }
};
