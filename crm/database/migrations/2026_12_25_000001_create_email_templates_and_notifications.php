<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Seulement les textes modifiés : les textes d'origine sont dans App\Services\EmailTemplates.
        Schema::create('email_templates', function (Blueprint $table) {
            $table->id();
            $table->string('key', 20);
            $table->string('language', 2);
            $table->string('subject');
            $table->text('body');
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['key', 'language']);
        });

        Schema::create('settings', function (Blueprint $table) {
            $table->string('key', 50)->primary();
            $table->text('value')->nullable();
            $table->timestamps();
        });

        // Les notifications se déduisent des dossiers ; seule leur lecture s'enregistre.
        Schema::create('notification_reads', function (Blueprint $table) {
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('key', 80);
            $table->timestamp('read_at');
            $table->primary(['user_id', 'key']);
        });

        Schema::table('exchanges', function (Blueprint $table) {
            $table->string('template', 20)->nullable();
            $table->string('uid', 60)->nullable()->unique();
            $table->foreignId('travel_request_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('trip_file_id')->nullable()->constrained()->nullOnDelete();
        });

        Schema::table('users', function (Blueprint $table) {
            $table->json('email_choices')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('email_choices'));
        Schema::table('exchanges', function (Blueprint $table) {
            $table->dropConstrainedForeignId('travel_request_id');
            $table->dropConstrainedForeignId('trip_file_id');
            $table->dropUnique(['uid']);
            $table->dropColumn(['template', 'uid']);
        });
        Schema::dropIfExists('notification_reads');
        Schema::dropIfExists('settings');
        Schema::dropIfExists('email_templates');
    }
};
