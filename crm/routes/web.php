<?php

use Illuminate\Support\Facades\Route;

// API only: the interface lives in the Next.js admin (/admin/crm). Health check is /up.
Route::get('/', fn () => response()->json(['service' => 'GET CRM API', 'status' => 'ok']));
