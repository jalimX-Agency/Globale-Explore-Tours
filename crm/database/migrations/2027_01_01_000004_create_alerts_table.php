<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('alerts', function (Blueprint $table) {
            $table->id();
            $table->string('key', 120)->unique(); // une alerte par sujet et par jour
            $table->string('kind', 20);
            $table->json('data');
            $table->unsignedInteger('count')->default(0);
            $table->timestamp('ready_at')->nullable(); // vide : pas encore assez pour prévenir quelqu'un
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('alerts');
    }
};
