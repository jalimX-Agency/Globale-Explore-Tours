<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\NewsletterSubscriber;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;

class NewsletterController extends Controller
{
    private const SHOWN = 2000;

    // Appelé par le site, avec la clé partagée.

    /** Dit au site quel email envoyer. Le visiteur, lui, voit toujours la même chose : on ne révèle pas qui est inscrit. */
    public function subscribe(Request $request)
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:254'],
            'language' => ['required', 'in:fr,en,es'],
            'consent_text' => ['nullable', 'string', 'max:255'],
            'visitor' => ['required', 'string', 'max:100'],
        ]);
        abort_unless(RateLimiter::attempt('newsletter-visitor:'.$data['visitor'], 8, fn () => true, 600), 429, "Trop d'essais.");

        $subscriber = NewsletterSubscriber::ask($data['email'], $data['language'], $data['consent_text'] ?? null);
        $mail = ! $subscriber->mailedJustNow();
        // Personne ne doit pouvoir remplir la boîte d'un autre.
        abort_if($mail && RateLimiter::tooManyAttempts($this->mailKey($subscriber), 5), 429, "Trop d'essais.");

        return ['mail' => $mail, 'status' => $subscriber->status(), 'token' => $subscriber->token];
    }

    /** L'email est parti. */
    public function sent(Request $request)
    {
        $subscriber = $this->byToken($request);
        $subscriber->update(['mailed_at' => now()]);
        RateLimiter::hit($this->mailKey($subscriber), 86400);

        return self::own($subscriber);
    }

    public function find(Request $request)
    {
        return self::own($this->byToken($request));
    }

    public function confirm(Request $request)
    {
        $subscriber = $this->byToken($request);
        $subscriber->confirm();

        return self::own($subscriber);
    }

    public function unsubscribe(Request $request)
    {
        $subscriber = $this->byToken($request);
        $subscriber->unsubscribe();

        return self::own($subscriber);
    }

    private function byToken(Request $request): NewsletterSubscriber
    {
        $data = $request->validate(['token' => ['required', 'string', 'max:64']]);
        NewsletterSubscriber::tidy();

        return NewsletterSubscriber::query()->where('token', $data['token'])->firstOrFail();
    }

    private function mailKey(NewsletterSubscriber $subscriber): string
    {
        return 'newsletter-mail:'.sha1($subscriber->email);
    }

    /** Ce que voit la personne qui a ouvert le lien de son email. */
    private static function own(NewsletterSubscriber $s): array
    {
        return ['email' => $s->email, 'status' => $s->status()];
    }

    // Réservé à la direction et à l'admin technique.

    private function adminsOnly(Request $request): void
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');
    }

    public function index(Request $request)
    {
        $this->adminsOnly($request);
        NewsletterSubscriber::tidy();
        $subscribers = NewsletterSubscriber::query()->latest('asked_at')->latest('id')->limit(self::SHOWN)->get();
        $clients = Contact::query()->whereIn('email_normalized', $subscribers->pluck('email'))
            ->get(['id', 'first_name', 'last_name', 'email_normalized'])->keyBy('email_normalized');

        return [
            'data' => $subscribers->map(fn (NewsletterSubscriber $s) => [
                'id' => $s->id,
                'email' => $s->email,
                'language' => $s->language,
                'status' => $s->status(),
                'asked_at' => $s->asked_at->toIso8601String(),
                'confirmed_at' => $s->confirmed_at?->toIso8601String(),
                'unsubscribed_at' => $s->unsubscribed_at?->toIso8601String(),
                'contact' => ($c = $clients->get($s->email)) ? ['id' => $c->id, 'name' => trim("$c->first_name $c->last_name") ?: $s->email] : null,
            ]),
            'meta' => ['total' => NewsletterSubscriber::count()],
        ];
    }

    /** Les adresses confirmées seulement, avec le lien qui permet à chacun de partir. */
    public function export(Request $request)
    {
        $this->adminsOnly($request);
        $rows = NewsletterSubscriber::query()->whereNotNull('confirmed_at')->whereNull('unsubscribed_at')->orderBy('email')->get();
        ActivityLog::record('newsletter.exported', null, null, ['count' => $rows->count()]);

        return ['data' => $rows->map(fn (NewsletterSubscriber $s) => [
            'email' => $s->email, 'language' => $s->language, 'confirmed_at' => $s->confirmed_at->toIso8601String(), 'token' => $s->token,
        ])];
    }

    public function destroy(Request $request)
    {
        $this->adminsOnly($request);
        $data = $request->validate(['ids' => ['required', 'array', 'min:1', 'max:'.self::SHOWN], 'ids.*' => ['integer']]);

        return ['done' => DB::transaction(function () use ($data) {
            $done = 0;
            foreach (array_chunk($data['ids'], 500) as $ids) {
                $done += NewsletterSubscriber::query()->whereIn('id', $ids)->delete();
            }
            ActivityLog::record('newsletter.deleted', null, null, ['count' => $done]);

            return $done;
        })];
    }
}
