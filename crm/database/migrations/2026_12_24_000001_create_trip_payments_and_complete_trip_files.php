<?php

use App\Models\Contact;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('trip_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('trip_file_id')->constrained()->cascadeOnDelete();
            $table->bigInteger('amount_cents');
            $table->date('received_on');
            $table->string('method', 20);
            $table->string('note')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::table('trip_files', function (Blueprint $table) {
            $table->foreignId('travel_request_id')->nullable()->constrained()->nullOnDelete();
            $table->string('cancelled_by', 10)->nullable(); // client, agence
            $table->date('cancelled_on')->nullable();
            $table->bigInteger('refund_cents')->default(0);
            $table->date('refunded_on')->nullable();
            $table->text('search_text')->nullable();
        });

        // Une place réservée n'a pas encore de nom.
        Schema::table('travelers', function (Blueprint $table) {
            $table->string('first_name')->nullable()->change();
            $table->string('last_name')->nullable()->change();
        });

        // Les dossiers déjà créés reçoivent leurs places, le client en premier, et leur demande d'origine.
        foreach (DB::table('trip_files')->get() as $file) {
            $quote = $file->quote_id ? DB::table('quotes')->find($file->quote_id) : null;
            $contact = DB::table('contacts')->find($file->contact_id);
            if (! DB::table('travelers')->where('trip_file_id', $file->id)->exists()) {
                for ($i = 0; $i < max(1, (int) ($quote->travelers_count ?? 1)); $i++) {
                    DB::table('travelers')->insert([
                        'trip_file_id' => $file->id, 'is_main' => $i === 0, 'created_at' => now(), 'updated_at' => now(),
                        'contact_id' => $i === 0 ? $file->contact_id : null, 'first_name' => $i === 0 ? $contact->first_name : null,
                        'last_name' => $i === 0 ? $contact->last_name : null, 'nationality' => $i === 0 ? $contact->nationality : null,
                    ]);
                }
            }
            if ($file->paid_cents > 0) {
                DB::table('trip_payments')->insert([
                    'trip_file_id' => $file->id, 'amount_cents' => $file->paid_cents, 'received_on' => substr($file->created_at, 0, 10),
                    'method' => 'virement', 'note' => 'Repris de l\'ancien dossier', 'created_at' => now(), 'updated_at' => now(),
                ]);
            }
            $names = DB::table('travelers')->where('trip_file_id', $file->id)->get()->map(fn ($t) => trim($t->first_name.' '.$t->last_name))->implode(' ');
            DB::table('trip_files')->where('id', $file->id)->update([
                'travel_request_id' => $quote?->travel_request_id,
                'search_text' => Contact::searchable($file->reference, $file->circuit, $names),
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('trip_payments');
        Schema::table('trip_files', function (Blueprint $table) {
            $table->dropConstrainedForeignId('travel_request_id');
            $table->dropColumn(['cancelled_by', 'cancelled_on', 'refund_cents', 'refunded_on', 'search_text']);
        });
    }
};
