<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('contacts', fn (Blueprint $table) => $table->json('preferences')->nullable());
        Schema::table('tasks', function (Blueprint $table) {
            $table->foreignId('given_by')->nullable()->constrained('users')->nullOnDelete(); // vide : la personne se l'est notée elle-même
            $table->timestamp('given_at')->nullable();
        });
        Schema::create('saved_filters', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('name', 40);
            $table->string('name_key', 80); // sans accents ni majuscules : deux filtres ne portent pas le même nom
            $table->json('query');
            $table->timestamps();
            $table->unique(['user_id', 'name_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('saved_filters');
        Schema::table('tasks', function (Blueprint $table) {
            $table->dropConstrainedForeignId('given_by');
            $table->dropColumn('given_at');
        });
        Schema::table('contacts', fn (Blueprint $table) => $table->dropColumn('preferences'));
    }
};
