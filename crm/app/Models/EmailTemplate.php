<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Un texte modifié par l'agence. Sans ligne ici, le texte d'origine sert (App\Services\EmailTemplates). */
class EmailTemplate extends Model
{
    protected $fillable = ['key', 'language', 'subject', 'body', 'updated_by'];
}
