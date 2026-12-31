<?php

namespace App\Enums;

enum Role: string
{
    case Direction = 'direction';
    case TechAdmin = 'tech_admin';
    case Apporteur = 'apporteur';

    public function isAdmin(): bool
    {
        return $this !== self::Apporteur;
    }

    /** Celui qui s'occupe de l'outil : il a tous les droits, et ses consultations des chiffres sont notées. */
    public function isTechnical(): bool
    {
        return $this === self::TechAdmin;
    }

    public function label(): string
    {
        return match ($this) {
            self::Direction => 'Direction',
            self::TechAdmin => 'Administrateur technique',
            self::Apporteur => "Apporteur d'affaires",
        };
    }
}
