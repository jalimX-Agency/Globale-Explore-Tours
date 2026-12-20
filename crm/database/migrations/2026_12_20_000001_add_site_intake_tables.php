<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Messages du formulaire de contact : pas forcément des prospects, convertis à la main.
        Schema::create('site_messages', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('email');
            $table->string('phone')->nullable();
            $table->string('subject')->nullable();
            $table->text('message');
            $table->string('language', 2)->default('fr');
            $table->boolean('read')->default(false)->index();
            $table->foreignId('contact_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('travel_request_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('received_at')->index();
            $table->timestamps();
        });

        // Tout ce que le site a déjà envoyé. La trace reste après suppression, pour qu'un
        // renvoi (reprise ou import) ne recrée jamais ce qui a été effacé.
        Schema::create('intake_receipts', function (Blueprint $table) {
            $table->string('uid', 100)->primary();
            $table->string('kind', 20)->index();
            $table->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('intake_receipts');
        Schema::dropIfExists('site_messages');
    }
};
