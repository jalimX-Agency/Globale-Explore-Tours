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

    public function label(): string
    {
        return match ($this) {
            self::Direction => 'Direction',
            self::TechAdmin => 'Administrateur technique',
            self::Apporteur => "Apporteur d'affaires",
        };
    }
}
