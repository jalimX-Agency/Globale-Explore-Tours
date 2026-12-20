<?php

namespace App\Services;

use App\Enums\ContactSource;
use App\Enums\RequestStage;
use App\Models\ActivityLog;
use App\Models\Contact;
use App\Models\SiteMessage;
use App\Models\TravelRequest;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Ce qui arrive des formulaires du site public. */
final class SiteIntake
{
    /** Statuts de l'ancienne console du site, pour l'import de l'historique. */
    private const LEGACY_STAGES = [
        'pending' => RequestStage::New,
        'contacted' => RequestStage::InDiscussion,
        'confirmed' => RequestStage::Won,
        'cancelled' => RequestStage::Lost,
    ];

    /** @return bool faux si cet envoi avait déjà été reçu */
    public function request(array $d): bool
    {
        return $this->once($d['uid'], 'request', function () use ($d) {
            $contact = $this->contact(
                $d['first_name'] ?? null, $d['last_name'], $d['email'], $d['phone'] ?? null, $d['language'] ?? 'fr',
                consent: true,
            );
            $travellers = (int) ($d['adults'] ?? 1) + (int) ($d['children'] ?? 0);
            $notes = collect([
                $d['message'] ?? null,
                ($d['tour_name'] ?? null) ? "Voyage : {$d['tour_name']}" : null,
                "Voyageurs : {$d['adults']} adulte(s), ".(int) ($d['children'] ?? 0).' enfant(s)',
                ($d['duration'] ?? null) ? "Durée souhaitée : {$d['duration']}" : null,
                ($d['budget'] ?? null) ? "Budget par personne : {$d['budget']}" : null,
                ($d['destinations'] ?? null) ? "Destinations d'intérêt : {$d['destinations']}" : null,
                ($d['heard_about'] ?? null) ? "Connu via : {$d['heard_about']}" : null,
                // Les coordonnées saisies peuvent différer de la fiche déjà connue : on les garde.
                'Saisi sur le site : '.trim(($d['first_name'] ?? '').' '.$d['last_name'])." · {$d['email']}".(($d['phone'] ?? null) ? " · {$d['phone']}" : ''),
            ])->filter()->implode("\n");

            $stage = self::LEGACY_STAGES[$d['status'] ?? 'pending'] ?? RequestStage::New;
            $this->openRequest($contact, $stage, [
                'destination' => Str::limit(($d['destinations'] ?? '') ?: ($d['tour_name'] ?? ''), 250, '') ?: null,
                'desired_start' => $d['preferred_date'] ?? null,
                'travelers_count' => max(1, min($travellers, 200)),
                'lost_reason' => $stage === RequestStage::Lost ? 'Annulée (ancienne console)' : null,
                'external_uid' => $d['uid'],
                'notes' => Str::limit($notes, 5000, ''),
            ], $d['received_at'] ?? null);
        });
    }

    public function message(array $d): bool
    {
        return $this->once($d['uid'], 'message', fn () => SiteMessage::create([
            'name' => Str::limit($d['name'], 250, ''),
            'email' => Str::limit($d['email'], 250, ''),
            'phone' => Str::limit($d['phone'] ?? '', 40, '') ?: null,
            'subject' => Str::limit($d['subject'] ?? '', 250, '') ?: null,
            'message' => $d['message'],
            'language' => $d['language'] ?? 'fr',
            'read' => (bool) ($d['read'] ?? false),
            'received_at' => isset($d['received_at']) ? Carbon::parse($d['received_at']) : now(),
        ]));
    }

    /** Transforme un message en demande ; sans effet si c'est déjà fait. */
    public function convert(SiteMessage $message): SiteMessage
    {
        return DB::transaction(function () use ($message) {
            $message = SiteMessage::lockForUpdate()->findOrFail($message->id);
            if ($message->travel_request_id) {
                return $message;
            }

            $parts = preg_split('/\s+/', trim($message->name));
            $last = array_pop($parts) ?: $message->email;
            $contact = $this->contact(
                implode(' ', $parts) ?: null, $last, $message->email, $message->phone, $message->language,
            );
            $request = $this->openRequest($contact, RequestStage::New, [
                'notes' => Str::limit('Message du site'.($message->subject ? " : {$message->subject}" : '')."\n\n{$message->message}", 5000, ''),
            ]);
            $message->update(['contact_id' => $contact->id, 'travel_request_id' => $request->id, 'read' => true]);

            return $message;
        });
    }

    private function once(string $uid, string $kind, \Closure $create): bool
    {
        return DB::transaction(function () use ($uid, $kind, $create) {
            // La clé primaire départage deux envois simultanés du même formulaire.
            if (DB::table('intake_receipts')->insertOrIgnore(['uid' => $uid, 'kind' => $kind]) === 0) {
                return false;
            }
            $create();

            return true;
        });
    }

    private function contact(?string $first, string $last, string $email, ?string $phone, string $language, bool $consent = false): Contact
    {
        $phone = $phone ? Str::limit($phone, 40, '') : null;
        $consentFields = $consent
            ? ['consent_at' => now(), 'consent_channel' => 'formulaire du site']
            : [];

        if ($existing = Contact::findDuplicate($email, $phone)) {
            // Une fiche archivée redevient visible : la personne revient d'elle-même.
            $existing->forceFill(['archived_at' => null, 'last_activity_at' => now()]
                + ($existing->consent_at ? [] : $consentFields))->save();

            return $existing;
        }

        $contact = Contact::create([
            'first_name' => $first ? Str::limit($first, 250, '') : null,
            'last_name' => Str::limit($last, 250, ''),
            'email' => Str::limit($email, 250, ''),
            'phone' => $phone,
            'language' => $language,
            'source' => ContactSource::Site->value,
            'last_activity_at' => now(),
        ] + $consentFields);
        ActivityLog::record('contact.created', $contact, null, ['id' => $contact->id]);

        return $contact;
    }

    private function openRequest(Contact $contact, RequestStage $stage, array $fields, ?string $receivedAt = null): TravelRequest
    {
        $request = new TravelRequest($fields + [
            'contact_id' => $contact->id,
            'stage' => $stage,
            'source' => ContactSource::Site->value,
            'apporteur_id' => $contact->apporteur_id,
            // Sans responsable : la direction attribue les prospects.
            'next_follow_up_at' => $stage->isActive() ? now()->addDay()->setTime(9, 0) : null,
        ]);
        if ($receivedAt) {
            $request->created_at = Carbon::parse($receivedAt);
        }
        $request->save();
        ActivityLog::record('request.created', $request);

        return $request;
    }
}
