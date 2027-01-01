<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\QuotePdf;
use App\Services\Register;
use Illuminate\Http\Request;

/** Le registre à montrer à la CNIL : la direction et l'administrateur technique seulement. */
class RegisterController extends Controller
{
    public function callAction($method, $parameters)
    {
        abort_unless(request()->user()->isAdmin(), 403, 'Réservé aux administrateurs.');

        return $this->{$method}(...array_values($parameters));
    }

    public function index()
    {
        return ['companies' => Register::companies(), 'kept' => Register::kept()];
    }

    public function update(Request $request, string $company)
    {
        abort_unless(isset(Register::COMPANIES[$company]), 404);
        $data = $request->validate([
            'country' => ['present', 'nullable', 'string', 'max:100'],
            'agreed_on' => ['present', 'nullable', 'date_format:Y-m-d', 'after:2000-01-01', 'before_or_equal:today'],
        ], ['country.max' => 'Ce nom de pays est trop long.', 'agreed_on.before_or_equal' => 'Cette date n\'est pas encore passée.', 'agreed_on.*' => 'Vérifiez la date.']);
        Register::complete($company, $data);

        return $this->index();
    }

    public function pdf()
    {
        $pdf = QuotePdf::print(view('register', $this->index() + ['agency' => config('agency')])->render(), 'Registre des données personnelles');

        return response($pdf, 200, ['Content-Type' => 'application/pdf', 'Cache-Control' => 'private, no-store']);
    }
}
