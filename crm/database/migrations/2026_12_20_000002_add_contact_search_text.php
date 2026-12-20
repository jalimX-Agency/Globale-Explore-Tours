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
        Schema::table('contacts', fn (Blueprint $t) => $t->text('search_text')->nullable());

        DB::table('contacts')->orderBy('id')->chunkById(200, function ($rows) {
            foreach ($rows as $c) {
                DB::table('contacts')->where('id', $c->id)
                    ->update(['search_text' => Contact::searchable($c->first_name, $c->last_name, $c->email, $c->country)]);
            }
        });
    }

    public function down(): void
    {
        Schema::table('contacts', fn (Blueprint $t) => $t->dropColumn('search_text'));
    }
};
