<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('imports', function (Blueprint $table) {
            $table->id();
            $table->uuid('uid')->unique(); // un envoi répété ne s'ajoute pas deux fois
            $table->string('file_name');
            $table->json('columns'); // titre et sens de chaque colonne, repris au prochain fichier semblable
            $table->json('answers')->nullable();
            $table->json('counts');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('cancelled_at')->nullable();
            $table->timestamps();
        });
        Schema::table('contacts', fn (Blueprint $table) => $table->foreignId('import_id')->nullable()->constrained('imports')->nullOnDelete());
        Schema::table('trip_files', function (Blueprint $table) {
            $table->foreignId('import_id')->nullable()->constrained('imports')->nullOnDelete();
            $table->boolean('payment_unknown')->default(false); // l'ancien fichier ne disait pas ce que le client a payé
        });
    }

    public function down(): void
    {
        Schema::table('trip_files', function (Blueprint $table) {
            $table->dropConstrainedForeignId('import_id');
            $table->dropColumn('payment_unknown');
        });
        Schema::table('contacts', fn (Blueprint $table) => $table->dropConstrainedForeignId('import_id'));
        Schema::dropIfExists('imports');
    }
};
