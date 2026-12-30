<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('partners', function (Blueprint $table) {
            $table->boolean('runs_trips')->default(false); // organise nos voyages sur place
            $table->boolean('sends_clients')->default(false); // vend nos voyages à ses clients
            $table->timestamp('archived_at')->nullable();
        });

        Schema::create('partner_contacts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('partner_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('job', 120)->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('email', 254)->nullable();
            $table->boolean('urgent')->default(false); // à appeler pendant un voyage
            $table->timestamps();
        });

        Schema::create('partner_trip_file', function (Blueprint $table) {
            $table->id();
            $table->foreignId('partner_id')->constrained()->restrictOnDelete();
            $table->foreignId('trip_file_id')->constrained()->cascadeOnDelete();
            $table->string('role', 20); // organise, envoie
            $table->string('reference', 60)->nullable(); // le numéro du dossier chez elle
            $table->timestamps();
            $table->unique(['partner_id', 'trip_file_id']);
        });

        foreach (DB::table('partners')->whereNotNull('contact')->get() as $p) {
            DB::table('partner_contacts')->insert(['partner_id' => $p->id, 'name' => $p->contact, 'created_at' => now(), 'updated_at' => now()]);
        }
        Schema::table('partners', fn (Blueprint $table) => $table->dropColumn('contact'));
    }

    public function down(): void
    {
        Schema::table('partners', fn (Blueprint $table) => $table->string('contact')->nullable());
        Schema::dropIfExists('partner_trip_file');
        Schema::dropIfExists('partner_contacts');
        Schema::table('partners', fn (Blueprint $table) => $table->dropColumn(['runs_trips', 'sends_clients', 'archived_at']));
    }
};
