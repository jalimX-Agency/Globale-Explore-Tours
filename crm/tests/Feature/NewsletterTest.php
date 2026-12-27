<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Contact;
use App\Models\NewsletterSubscriber;
use App\Models\TravelRequest;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class NewsletterTest extends TestCase
{
    use RefreshDatabase;

    private const KEY = 'test-intake-key-test-intake-key-0123';

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.intake.key' => self::KEY]);
    }

    private function site(string $path, array $data)
    {
        return $this->postJson("/api/intake/newsletter$path", $data, ['X-Intake-Key' => self::KEY]);
    }

    private function subscribe(string $email = 'Lea@Example.com', string $visitor = 'v1')
    {
        return $this->site('', ['email' => $email, 'language' => 'es', 'consent_text' => 'Newsletter', 'visitor' => $visitor]);
    }

    private function actAs(Role $role): void
    {
        Sanctum::actingAs(User::create(['name' => 'x', 'email' => $role->value.'@get.fr', 'password' => 'secret-pass-123', 'role' => $role])->fresh());
    }

    public function test_the_shared_key_is_required(): void
    {
        $this->postJson('/api/intake/newsletter', ['email' => 'a@b.fr', 'language' => 'fr', 'visitor' => 'v'])->assertUnauthorized();
        $this->assertSame(0, NewsletterSubscriber::count());
    }

    public function test_an_address_counts_only_once_confirmed_and_creates_no_client(): void
    {
        $token = $this->subscribe()->assertOk()->assertJson(['mail' => true, 'status' => 'pending'])->json('token');
        $this->site('/find', ['token' => $token])->assertOk()->assertExactJson(['email' => 'lea@example.com', 'status' => 'pending']);
        $this->site('/confirm', ['token' => $token])->assertOk()->assertJson(['status' => 'confirmed']);
        $this->site('/confirm', ['token' => $token])->assertOk();
        $this->site('/confirm', ['token' => 'wrong'])->assertNotFound();

        $this->assertSame(1, NewsletterSubscriber::count());
        $this->assertSame(0, Contact::count() + TravelRequest::count());
    }

    public function test_a_second_click_mails_once_but_a_failed_email_is_tried_again(): void
    {
        $token = $this->subscribe()->json('token');
        $this->subscribe('lea@example.com')->assertJson(['mail' => true, 'token' => $token]); // le premier email n'est pas parti
        $this->site('/sent', ['token' => $token])->assertOk();
        $this->subscribe()->assertJson(['mail' => false]);
        $this->travel(3)->minutes();
        $this->subscribe()->assertJson(['mail' => true]);
    }

    public function test_someone_else_cannot_undo_a_confirmed_address(): void
    {
        $token = $this->subscribe()->json('token');
        $this->site('/confirm', ['token' => $token]);
        $this->subscribe()->assertJson(['status' => 'confirmed', 'mail' => true]);
        $this->assertSame('confirmed', NewsletterSubscriber::first()->status());
    }

    public function test_leaving_and_coming_back(): void
    {
        $token = $this->subscribe()->json('token');
        $this->site('/confirm', ['token' => $token]);
        $this->site('/unsubscribe', ['token' => $token])->assertJson(['status' => 'unsubscribed']);
        $this->site('/confirm', ['token' => $token])->assertJson(['status' => 'confirmed']);

        $this->site('/unsubscribe', ['token' => $token]);
        $this->subscribe()->assertJson(['status' => 'pending']); // par le formulaire, il faut confirmer de nouveau
    }

    public function test_tries_are_limited_per_visitor_and_per_mailbox(): void
    {
        foreach (range(1, 8) as $i) {
            $this->subscribe("a$i@example.com")->assertOk();
        }
        $this->subscribe('a9@example.com')->assertTooManyRequests();

        foreach (range(1, 5) as $i) {
            $token = $this->subscribe('victime@example.com', "autre$i")->assertJson(['mail' => true])->json('token');
            $this->site('/sent', ['token' => $token]);
            $this->travel(3)->minutes();
        }
        $this->subscribe('victime@example.com', 'encore')->assertTooManyRequests();
    }

    public function test_old_addresses_are_erased(): void
    {
        $this->subscribe('oubli@example.com');
        $left = $this->subscribe('parti@example.com')->json('token');
        $this->site('/unsubscribe', ['token' => $left]);
        $kept = $this->subscribe('fidele@example.com')->json('token');
        $this->site('/confirm', ['token' => $kept]);

        $this->travel(31)->days();
        NewsletterSubscriber::tidy();
        $this->assertEqualsCanonicalizing(['parti@example.com', 'fidele@example.com'], NewsletterSubscriber::pluck('email')->all());
        $this->travel(3)->years();
        NewsletterSubscriber::tidy();
        $this->assertSame(['fidele@example.com'], NewsletterSubscriber::pluck('email')->all());
    }

    public function test_admins_see_export_and_delete(): void
    {
        $client = Contact::create(['first_name' => 'Léa', 'last_name' => 'Roy', 'email' => 'LEA@example.com', 'source' => 'site']);
        $token = $this->subscribe()->json('token');
        $this->site('/confirm', ['token' => $token]);
        $this->subscribe('attente@example.com');
        $this->actAs(Role::Direction);

        $list = $this->getJson('/api/newsletter')->assertOk()->assertJsonPath('meta.total', 2)->assertJsonMissingPath('data.0.token');
        $lea = collect($list->json('data'))->firstWhere('email', 'lea@example.com');
        $this->assertSame(['id' => $client->id, 'name' => 'Léa Roy'], $lea['contact']);

        $this->getJson('/api/newsletter/export')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.token', $token);
        $this->postJson('/api/newsletter/delete', ['ids' => [$lea['id']]])->assertExactJson(['done' => 1]);
        $this->site('/find', ['token' => $token])->assertNotFound();
        $this->assertSame(1, Contact::count());
    }

    public function test_apporteurs_have_no_access(): void
    {
        $this->subscribe();
        $this->actAs(Role::Apporteur);
        $this->getJson('/api/newsletter')->assertForbidden();
        $this->getJson('/api/newsletter/export')->assertForbidden();
        $this->postJson('/api/newsletter/delete', ['ids' => [1]])->assertForbidden();
        $this->assertSame(1, NewsletterSubscriber::count());
    }
}
