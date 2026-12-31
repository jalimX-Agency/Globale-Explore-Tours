<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->string('name'); // tel qu'il s'écrit sur le devis
            $table->string('type', 20);
            $table->string('destination')->nullable(); // vide : vendu partout
            $table->integer('price_cents')->nullable(); // vide : saisi dans chaque devis
            $table->string('unit', 10); // personne, voyage, nuit
            $table->unsignedTinyInteger('vat_rate')->default(0);
            $table->timestamps();
            $table->softDeletes(); // « Défaire »
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
