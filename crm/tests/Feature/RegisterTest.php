<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\ActivityLog;
use App\Models\Setting;
use App\Models\User;
use App\Services\Journal;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RegisterTest extends TestCase
{
    use RefreshDatabase;

    private function actAs(Role $role): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => $role, 'name' => 'Laura']));
    }

    public function test_the_register_says_what_the_settings_say(): void
    {
        $this->actAs(Role::Direction);
        $this->getJson('/api/personal-data/register')->assertOk()->assertJsonPath('companies.0', ['key' => 'vercel', 'name' => 'Vercel', 'role' => 'Affiche le site et le CRM', 'data' => 'Formulaires, pages du CRM', 'country' => null, 'agreed_on' => null])
            ->assertJsonPath('kept.1.time', '5 ans après le dernier voyage');
        Setting::create(['key' => 'retention_client', 'value' => '3']);
        $this->getJson('/api/personal-data/register')->assertJsonPath('kept.1.time', '3 ans après le dernier voyage');
        $this->assertStringStartsWith('%PDF', $this->get('/api/personal-data/register/pdf')->assertOk()->getContent());
    }

    public function test_a_country_and_an_agreement_are_kept_and_noted(): void
    {
        $this->actAs(Role::Direction);
        $this->putJson('/api/personal-data/register/neon', ['country' => 'Allemagne', 'agreed_on' => null])->assertOk();
        $this->putJson('/api/personal-data/register/r2', ['country' => 'Pays-Bas', 'agreed_on' => '2026-05-04'])->assertOk()->assertJsonPath('companies.2.country', 'Allemagne')->assertJsonPath('companies.3.agreed_on', '2026-05-04');
        $this->putJson('/api/personal-data/register/r2', ['country' => 'Pays-Bas', 'agreed_on' => '2026-05-04'])->assertOk(); // rien de changé
        $this->putJson('/api/personal-data/register/r2', ['country' => null, 'agreed_on' => now()->addDay()->toDateString()])->assertUnprocessable();
        $this->putJson('/api/personal-data/register/inconnu', ['country' => null, 'agreed_on' => null])->assertNotFound();
        $logs = ActivityLog::query()->where('action', 'register.updated')->get();
        $this->assertCount(2, $logs);
        $this->assertSame('a modifié Cloudflare R2 dans le registre des données', implode('', (new Journal($logs))->lines()[1]['text']));
        $this->assertSame([['Pays', '—', 'Pays-Bas'], ['Accord signé', '—', '04/05/2026']], (new Journal($logs))->lines()[1]['changes']);
    }

    public function test_an_apporteur_never_sees_it(): void
    {
        $this->actAs(Role::Apporteur);
        $this->getJson('/api/personal-data/register')->assertForbidden();
        $this->get('/api/personal-data/register/pdf')->assertForbidden();
        $this->putJson('/api/personal-data/register/neon', ['country' => 'France', 'agreed_on' => null])->assertForbidden();
    }
}
