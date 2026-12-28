<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('apporteurs', function (Blueprint $table) {
            $table->string('email')->nullable(); // aussi pour qui n'a pas de compte
        });
        Schema::table('users', function (Blueprint $table) {
            $table->string('access_token', 64)->nullable()->unique(); // empreinte du lien qui permet de choisir son mot de passe
            $table->timestamp('access_expires_at')->nullable();
        });
        Schema::table('trip_files', function (Blueprint $table) {
            $table->unsignedInteger('commission_rate_bp')->nullable(); // le taux du jour de la vente
        });

        Schema::create('commission_payouts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('apporteur_id')->constrained()->restrictOnDelete();
            $table->date('paid_on');
            $table->string('method', 20);
            $table->string('invoice_number', 60)->nullable();
            $table->bigInteger('amount_cents');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
        Schema::create('commission_payout_lines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('commission_payout_id')->constrained()->cascadeOnDelete();
            $table->foreignId('trip_file_id')->constrained()->restrictOnDelete();
            $table->bigInteger('amount_cents'); // négatif : une commission reprise
        });

        foreach (DB::table('apporteurs')->get() as $a) {
            DB::table('apporteurs')->where('id', $a->id)->update(['email' => $a->user_id ? DB::table('users')->where('id', $a->user_id)->value('email') : null]);
            DB::table('trip_files')->where('apporteur_id', $a->id)->update(['commission_rate_bp' => $a->commission_rate_bp]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('commission_payout_lines');
        Schema::dropIfExists('commission_payouts');
        Schema::table('trip_files', fn (Blueprint $table) => $table->dropColumn('commission_rate_bp'));
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['access_token']);
            $table->dropColumn(['access_token', 'access_expires_at']);
        });
        Schema::table('apporteurs', fn (Blueprint $table) => $table->dropColumn('email'));
    }
};
