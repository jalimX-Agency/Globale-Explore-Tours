<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Setting;
use App\Services\EmailTemplates;
use Illuminate\Http\Request;

class EmailTemplateController extends Controller
{
    public function index(Request $request)
    {
        self::adminOnly($request);

        return ['data' => EmailTemplates::all(), 'variables' => EmailTemplates::VARIABLES, 'review_link' => Setting::read(EmailTemplates::REVIEW_LINK)];
    }

    public function update(Request $request, string $key)
    {
        self::adminOnly($request);
        abort_unless(isset(EmailTemplates::ALL[$key]), 404);
        $data = $request->validate([
            'texts' => ['required', 'array:'.implode(',', EmailTemplates::LANGUAGES)],
            'review_link' => ['nullable', 'url:https', 'max:500'],
        ] + collect(EmailTemplates::LANGUAGES)->flatMap(fn ($l) => [
            "texts.$l.subject" => ['required', 'string', 'max:200'],
            "texts.$l.body" => ['required', 'string', 'max:5000'],
        ])->all(), [
            'texts.*.subject.required' => 'Écrivez un objet dans chaque langue.',
            'texts.*.body.required' => 'Écrivez un message dans chaque langue.',
            'review_link.url' => 'Collez le lien complet, qui commence par https://',
        ]);
        foreach ($data['texts'] as $text) {
            if ($unknown = EmailTemplates::unknownVariables($text['subject'].' '.$text['body'])) {
                return response()->json(['message' => "« {{$unknown[0]}} » n'existe pas. Utilisez les boutons sous le message."], 422);
            }
        }

        EmailTemplates::save($key, $data['texts'], $request->user()->id);
        if ($key === 'merci') {
            Setting::updateOrCreate(['key' => EmailTemplates::REVIEW_LINK], ['value' => $data['review_link'] ?? null]);
        }
        ActivityLog::record('email_template.updated', null, null, ['key' => $key]);

        return $this->index($request);
    }

    private static function adminOnly(Request $request): void
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');
    }
}
