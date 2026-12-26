<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('documents', function (Blueprint $table) {
            $table->id();
            $table->uuid('uid')->unique(); // choisi par le navigateur : le même envoi ne crée qu'un document
            // Vide quand le dossier n'existe plus et que les fichiers restent à effacer.
            $table->foreignId('trip_file_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('traveler_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('type')->nullable();
            $table->string('name')->nullable();
            $table->string('mime')->nullable();
            $table->unsignedInteger('size')->default(0);
            $table->unsignedSmallInteger('parts')->default(0);
            $table->string('path');
            $table->timestamp('sent_at')->nullable();
            $table->boolean('client_has_old')->default(false);
            $table->timestamp('saved_at')->nullable()->index(); // vide : fichier reçu, pas encore rangé
            $table->softDeletes();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('documents');
    }
};
