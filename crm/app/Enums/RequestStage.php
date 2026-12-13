<?php

namespace App\Enums;

enum RequestStage: string
{
    case New = 'nouveau';
    case ToContact = 'a_contacter';
    case InDiscussion = 'en_discussion';
    case QuoteSent = 'devis_envoye';
    case Won = 'gagne';
    case Lost = 'perdu';

    public function isActive(): bool
    {
        return ! in_array($this, [self::Won, self::Lost], true);
    }

    public function label(): string
    {
        return match ($this) {
            self::New => 'Nouveau',
            self::ToContact => 'À contacter',
            self::InDiscussion => 'En discussion',
            self::QuoteSent => 'Devis envoyé',
            self::Won => 'Gagné',
            self::Lost => 'Perdu',
        };
    }

    /** Étapes vers lesquelles une demande peut avancer (cahier des charges 6.2). */
    public function allowedNext(): array
    {
        return match ($this) {
            self::New => [self::ToContact, self::Lost],
            self::ToContact => [self::InDiscussion, self::Lost],
            self::InDiscussion => [self::QuoteSent, self::Lost],
            self::QuoteSent => [self::Won, self::Lost, self::InDiscussion],
            self::Won => [],
            self::Lost => [self::New], // réouvrable
        };
    }
}
