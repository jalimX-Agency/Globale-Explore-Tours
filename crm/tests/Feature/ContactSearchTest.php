<?php

namespace Tests\Feature;

use App\Models\Contact;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ContactSearchTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_contact_is_found_by_full_name_accentless_name_or_local_phone(): void
    {
        $julie = Contact::create(['first_name' => 'Julie', 'last_name' => 'Moreau', 'phone' => '+33 6 12 00 00 01']);
        $ana = Contact::create(['first_name' => 'Ana', 'last_name' => 'López', 'email' => 'a.l@example.com', 'country' => 'Espagne']);

        $found = fn (string $q) => Contact::query()->search($q)->pluck('id')->all();

        foreach (['julie moreau', 'Moreau Julie', '06 12 00 00 01', '0033612000001', '+33612000001', '612 00'] as $q) {
            $this->assertSame([$julie->id], $found($q), $q);
        }
        foreach (['lopez', 'LÓPEZ', 'ana espagne', 'a.l@example'] as $q) {
            $this->assertSame([$ana->id], $found($q), $q);
        }
        $this->assertSame([], $found('julie lopez'));
        $this->assertSame([], $found('%'));
        $this->assertSame([], $found('_'));
    }
}
