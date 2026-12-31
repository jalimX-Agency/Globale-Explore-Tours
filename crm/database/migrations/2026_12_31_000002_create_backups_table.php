<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Le registre des copies. Il n'entre dans aucune copie : revenir en arrière ne doit pas en faire oublier.
        Schema::create('backups', function (Blueprint $table) {
            $table->id();
            $table->string('file', 60)->unique();
            $table->string('kind', 10); // nuit, main, avant (un retour)
            $table->string('state', 10)->default('en_cours'); // en_cours, complete, echouee
            $table->string('step', 12)->default('donnees'); // donnees, documents, relecture
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->string('error')->nullable();
            $table->unsignedBigInteger('size')->default(0);
            $table->json('counts')->nullable();
            $table->json('documents')->nullable(); // [dossier du fichier, nombre de morceaux]
            $table->unsignedInteger('copied')->default(0);
            $table->string('key_print', 16)->nullable();
            $table->timestamp('taken_at')->index();
            $table->timestamp('tested_at')->nullable();
            $table->boolean('test_ok')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('backups');
    }
};
