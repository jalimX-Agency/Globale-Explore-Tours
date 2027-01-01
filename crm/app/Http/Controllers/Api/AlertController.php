<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Alerts;
use Illuminate\Http\Request;

/** Le site demande ce qu'il doit envoyer, puis dit ce qui est parti. */
class AlertController extends Controller
{
    public function index()
    {
        return ['alerts' => Alerts::waiting()];
    }

    public function sent(Request $request)
    {
        $data = $request->validate(['keys' => ['required', 'array', 'max:20'], 'keys.*' => ['string', 'max:120']]);
        Alerts::sent($data['keys']);

        return response()->noContent();
    }
}
