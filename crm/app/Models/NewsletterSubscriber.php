<?php

namespace App\Models;

use App\Services\ContactNormalizer;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

/**
 * Une adresse laissée au bas du site. Ni une demande ni un prospect : elle reste dans sa propre liste.
 * Elle ne compte qu'une fois confirmée depuis la boîte mail elle-même.
 */
class NewsletterSubscriber extends Model
{
    /** Sans confirmation, l'adresse est effacée après ce délai. */
    public const PENDING_DAYS = 30;

    /** Une désinscription est gardée ce temps-là, comme preuve, puis effacée. */
    public const UNSUBSCRIBED_YEARS = 3;

    /** Un second clic juste après le premier ne renvoie pas d'email. */
    public const MAIL_AGAIN_MINUTES = 2;

    protected $fillable = ['email', 'language', 'token', 'consent_text', 'asked_at', 'mailed_at', 'confirmed_at', 'unsubscribed_at'];

    protected $hidden = ['token'];

    protected function casts(): array
    {
        return ['asked_at' => 'datetime', 'mailed_at' => 'datetime', 'confirmed_at' => 'datetime', 'unsubscribed_at' => 'datetime'];
    }

    public function status(): string
    {
        return match (true) {
            $this->unsubscribed_at !== null => 'unsubscribed',
            $this->confirmed_at !== null => 'confirmed',
            default => 'pending',
        };
    }

    /** Quelqu'un a écrit cette adresse au bas du site : rien ne prouve encore que c'est la sienne. */
    public static function ask(string $email, string $language, ?string $consent): self
    {
        self::tidy();
        $asked = ['language' => $language, 'consent_text' => $consent, 'asked_at' => now()];
        $subscriber = self::createOrFirst(['email' => ContactNormalizer::email($email)], $asked + ['token' => Str::random(48)]);

        // Déjà confirmée : une demande venue d'ailleurs ne change rien à son inscription.
        if (! $subscriber->wasRecentlyCreated && $subscriber->status() !== 'confirmed') {
            $subscriber->update($asked + ['confirmed_at' => null, 'unsubscribed_at' => null]);
        }

        return $subscriber;
    }

    public function mailedJustNow(): bool
    {
        return $this->mailed_at !== null && $this->mailed_at->gt(now()->subMinutes(self::MAIL_AGAIN_MINUTES));
    }

    /** Aussi pour revenir après une désinscription : le lien prouve que la boîte est la sienne. */
    public function confirm(): void
    {
        if ($this->status() !== 'confirmed') {
            $this->update(['confirmed_at' => now(), 'unsubscribed_at' => null]);
        }
    }

    public function unsubscribe(): void
    {
        if ($this->status() !== 'unsubscribed') {
            $this->update(['unsubscribed_at' => now()]);
        }
    }

    /** Efface ce que nous n'avons plus de raison de garder. */
    public static function tidy(): void
    {
        self::query()->whereNull('confirmed_at')->whereNull('unsubscribed_at')
            ->where('asked_at', '<', now()->subDays(self::PENDING_DAYS))->delete();
        self::query()->where('unsubscribed_at', '<', now()->subYears(self::UNSUBSCRIBED_YEARS))->delete();
    }
}
