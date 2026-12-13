<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Décision n°1 : 10 % du prix de vente du dossier, taux en points de base (1000 = 10 %).
        Schema::create('apporteurs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->unique()->constrained()->nullOnDelete();
            $table->string('name');
            $table->string('phone')->nullable();
            $table->unsignedInteger('commission_rate_bp')->default(1000);
            $table->string('commission_base')->default('sale_price');
            $table->date('started_on')->nullable();
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('contacts', function (Blueprint $table) {
            $table->id();
            $table->string('civility', 10)->nullable();
            $table->string('first_name')->nullable();
            $table->string('last_name');
            $table->string('email')->nullable();
            $table->string('email_normalized')->nullable()->index();
            $table->string('phone')->nullable();
            $table->string('phone_e164')->nullable()->index();
            $table->string('whatsapp')->nullable();
            $table->text('address')->nullable();
            $table->string('country')->nullable();
            $table->string('nationality')->nullable();
            $table->string('language', 2)->default('fr');
            $table->string('source')->default('autre');
            $table->string('origin_page')->nullable();
            $table->foreignId('apporteur_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('consent_at')->nullable();
            $table->string('consent_channel')->nullable();
            $table->text('consent_text')->nullable();
            $table->boolean('opted_out')->default(false);
            $table->json('tags')->nullable();
            $table->timestamp('last_activity_at')->nullable();
            $table->timestamp('archived_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('travel_requests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $table->string('stage')->default('nouveau')->index();
            $table->string('source')->default('autre');
            $table->string('destination')->nullable();
            $table->unsignedBigInteger('budget_cents')->nullable();
            $table->date('desired_start')->nullable();
            $table->date('desired_end')->nullable();
            $table->unsignedSmallInteger('travelers_count')->nullable();
            $table->string('lost_reason')->nullable();
            $table->timestamp('next_follow_up_at')->nullable()->index();
            $table->foreignId('owner_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('apporteur_id')->nullable()->constrained()->nullOnDelete();
            $table->string('external_uid')->nullable()->unique(); // anti-doublon formulaire du site
            $table->text('notes')->nullable();
            $table->timestamps();
        });

        Schema::create('quotes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('travel_request_id')->constrained()->cascadeOnDelete();
            $table->string('reference', 20); // GE-AAAAMMJJ-XXXX
            $table->unsignedSmallInteger('version')->default(1);
            $table->string('status')->default('brouillon');
            $table->string('subject');
            $table->string('destination')->nullable();
            $table->date('departure_on')->nullable();
            $table->date('return_on')->nullable();
            $table->unsignedSmallInteger('travelers_count')->nullable();
            $table->date('valid_until')->nullable();
            $table->string('currency', 3)->default('EUR');
            $table->bigInteger('total_cents')->default(0);
            $table->text('conditions')->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['reference', 'version']);
        });

        Schema::create('quote_lines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('quote_id')->constrained()->cascadeOnDelete();
            $table->string('label');
            $table->unsignedInteger('quantity')->default(1);
            $table->bigInteger('unit_price_cents')->default(0);
            $table->unsignedSmallInteger('position')->default(0);
            $table->timestamps();
        });

        Schema::create('trip_files', function (Blueprint $table) {
            $table->id();
            $table->string('reference', 20)->unique();
            $table->foreignId('quote_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $table->foreignId('apporteur_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('owner_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('status')->default('en_attente')->index();
            $table->string('circuit')->nullable();
            $table->date('departure_on')->nullable();
            $table->date('return_on')->nullable();
            $table->string('currency', 3)->default('EUR');
            $table->bigInteger('total_cents')->default(0);
            $table->bigInteger('deposit_cents')->default(0);
            $table->bigInteger('paid_cents')->default(0);
            $table->string('cancel_reason')->nullable();
            $table->timestamps();
        });

        Schema::create('travelers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('trip_file_id')->constrained()->cascadeOnDelete();
            $table->foreignId('contact_id')->nullable()->constrained()->nullOnDelete();
            $table->string('first_name');
            $table->string('last_name');
            $table->date('birth_date')->nullable();
            $table->string('nationality')->nullable();
            $table->text('passport_number')->nullable(); // chiffré au niveau du champ
            $table->date('passport_expires_on')->nullable();
            $table->text('special_needs')->nullable();
            $table->boolean('is_main')->default(false);
            $table->timestamps();
        });

        Schema::create('tasks', function (Blueprint $table) {
            $table->id();
            $table->string('title');
            $table->timestamp('due_at')->nullable()->index();
            $table->string('status')->default('a_faire');
            $table->foreignId('owner_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('origin')->default('manuelle');
            $table->nullableMorphs('taskable');
            $table->timestamps();
        });

        Schema::create('exchanges', function (Blueprint $table) {
            $table->id();
            $table->string('channel'); // email, whatsapp, appel, note
            $table->string('direction')->default('sortant');
            $table->timestamp('occurred_at');
            $table->string('subject')->nullable();
            $table->text('body')->nullable();
            $table->nullableMorphs('exchangeable');
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('partners', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('country')->nullable();
            $table->string('contact')->nullable();
            $table->text('conditions')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
        });

        Schema::create('activity_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('action');
            $table->nullableMorphs('subject');
            $table->json('before')->nullable();
            $table->json('after')->nullable();
            $table->string('ip', 45)->nullable();
            $table->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        foreach (['activity_logs', 'partners', 'exchanges', 'tasks', 'travelers', 'trip_files', 'quote_lines', 'quotes', 'travel_requests', 'contacts', 'apporteurs'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
