<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Un document peut arriver avant le voyage : il attend alors sur la fiche du client. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('documents', function (Blueprint $table) {
            // Garde la fiche d'où il vient une fois rangé dans un voyage : il peut y retourner.
            $table->foreignId('contact_id')->nullable()->index()->constrained()->nullOnDelete();
            $table->date('erase_on')->nullable(); // un passeport sans voyage seulement
        });
    }

    public function down(): void
    {
        Schema::table('documents', function (Blueprint $table) {
            $table->dropConstrainedForeignId('contact_id');
            $table->dropColumn('erase_on');
        });
    }
};
