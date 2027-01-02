<?php

use App\Http\Controllers\Api\AccessController;
use App\Http\Controllers\Api\AlertController;
use App\Http\Controllers\Api\ApporteurController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BackupController;
use App\Http\Controllers\Api\BankAccountController;
use App\Http\Controllers\Api\ContactController;
use App\Http\Controllers\Api\ContactDocumentController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\DepartureController;
use App\Http\Controllers\Api\DocumentController;
use App\Http\Controllers\Api\EmailTemplateController;
use App\Http\Controllers\Api\ImportController;
use App\Http\Controllers\Api\IntakeController;
use App\Http\Controllers\Api\JournalController;
use App\Http\Controllers\Api\MessageController;
use App\Http\Controllers\Api\NewsletterController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\PartnerController;
use App\Http\Controllers\Api\PersonalDataController;
use App\Http\Controllers\Api\PreferenceController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\QuoteController;
use App\Http\Controllers\Api\RegisterController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\SavedFilterController;
use App\Http\Controllers\Api\SearchController;
use App\Http\Controllers\Api\SecurityController;
use App\Http\Controllers\Api\SiteMessageController;
use App\Http\Controllers\Api\TagController;
use App\Http\Controllers\Api\TaskController;
use App\Http\Controllers\Api\TeamController;
use App\Http\Controllers\Api\TourController;
use App\Http\Controllers\Api\TravelRequestController;
use App\Http\Controllers\Api\TripFileController;
use App\Http\Controllers\Api\VoyageController;
use Illuminate\Support\Facades\Route;

// Entrer : le mot de passe, puis le code si le compte en a un, puis la session.
Route::middleware(['throttle:120,1', 'crm.open'])->prefix('auth')->group(function () {
    Route::post('/login', [AuthController::class, 'login']);
    Route::post('/code', [AuthController::class, 'code']);
    Route::post('/setup', [AuthController::class, 'setup']);
    Route::post('/later', [AuthController::class, 'later']);
    Route::post('/session', [AuthController::class, 'session']);
});

// Formulaires du site public : clé partagée, pas de compte.
Route::middleware(['throttle:600,1', 'intake.key', 'crm.open'])->prefix('intake')->group(function () {
    Route::post('/backup', [BackupController::class, 'night']);
    Route::post('/requests', [IntakeController::class, 'request']);
    Route::post('/messages', [IntakeController::class, 'message']);
    Route::post('/missing', [IntakeController::class, 'missing']);
    Route::post('/acknowledged', [IntakeController::class, 'acknowledged']);
    Route::post('/alerts', [AlertController::class, 'index']);
    Route::post('/alerts/sent', [AlertController::class, 'sent']);
    Route::post('/morning', [NotificationController::class, 'morning']);
    Route::post('/newsletter', [NewsletterController::class, 'subscribe']);
    Route::post('/newsletter/sent', [NewsletterController::class, 'sent']);
    Route::post('/newsletter/find', [NewsletterController::class, 'find']);
    Route::post('/newsletter/confirm', [NewsletterController::class, 'confirm']);
    Route::post('/newsletter/unsubscribe', [NewsletterController::class, 'unsubscribe']);
    Route::post('/access/find', [AccessController::class, 'find']);
    Route::post('/access', [AccessController::class, 'choose']);
    Route::post('/access/forgot', [AccessController::class, 'forgot']);
    Route::post('/access/code', [AccessController::class, 'code']);
});

Route::middleware(['auth:sanctum', 'crm.active'])->group(function () {
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::put('/me/password', [AuthController::class, 'password'])->middleware('throttle:5,15');
    Route::get('/me/security', [SecurityController::class, 'show']);
    Route::post('/me/two-factor', [SecurityController::class, 'prepare']);
    Route::post('/me/two-factor/email', [SecurityController::class, 'prepareEmail']);
    Route::post('/me/two-factor/confirm', [SecurityController::class, 'confirm']);
    Route::delete('/me/two-factor', [SecurityController::class, 'disable']);
    Route::post('/me/recovery-codes', [SecurityController::class, 'codes']);
    Route::delete('/me/devices/{device?}', [SecurityController::class, 'signOut'])->whereNumber('device');

    Route::get('/team', [TeamController::class, 'index']);
    Route::post('/team', [TeamController::class, 'store']);
    Route::post('/team/sign-out', [TeamController::class, 'signOut']);
    Route::post('/team/active', [TeamController::class, 'activate']);
    Route::put('/team/{user}', [TeamController::class, 'update']);
    Route::post('/team/{user}/link', [TeamController::class, 'link']);
    Route::post('/team/{user}/reset', [TeamController::class, 'reset']);
    Route::post('/team/{user}/tours', [TeamController::class, 'tours']);

    Route::get('/dashboard', DashboardController::class);
    Route::get('/inbox-counts', [DashboardController::class, 'inbox']);

    Route::get('/search', SearchController::class);
    Route::get('/journal', [JournalController::class, 'index']);
    Route::post('/journal/export', [JournalController::class, 'export']);

    Route::get('/contacts', [ContactController::class, 'index']);
    Route::post('/contacts', [ContactController::class, 'store']);
    Route::post('/contacts/bulk', [ContactController::class, 'bulk']);
    Route::get('/contacts/filters', [ContactController::class, 'filters']);
    Route::get('/contacts/deletion', [ContactController::class, 'deletion']);
    Route::post('/contacts/{contact}/exchanges', [ContactController::class, 'exchange']);
    Route::get('/contacts/{contact}/compose', [MessageController::class, 'compose']);
    Route::post('/contacts/{contact}/messages', [MessageController::class, 'store']);
    Route::get('/contacts/{contact}', [ContactController::class, 'show']);
    Route::patch('/contacts/{contact}', [ContactController::class, 'update']);
    Route::put('/contacts/{contact}/apporteur', [ContactController::class, 'attribute']);
    Route::delete('/contacts/{contact}', [ContactController::class, 'destroy']);
    Route::put('/contacts/{contact}/tags', [TagController::class, 'set']);
    Route::put('/contacts/{contact}/preferences', PreferenceController::class);
    Route::post('/contacts/{contact}/uploads/{uid}/{part}', [ContactDocumentController::class, 'part'])->whereNumber('part');
    Route::post('/contacts/{contact}/documents', [ContactDocumentController::class, 'store']);
    Route::post('/contacts/{contact}/documents/change', [ContactDocumentController::class, 'change']);
    Route::patch('/contacts/{contact}/documents/{document}', [ContactDocumentController::class, 'update'])->whereNumber('document');
    Route::get('/contacts/{contact}/documents/{document}/file', [ContactDocumentController::class, 'file']);
    Route::get('/tags', [TagController::class, 'index']);
    Route::put('/tags', [TagController::class, 'change']);
    Route::post('/saved-filters', [SavedFilterController::class, 'store']);
    Route::put('/saved-filters/{id}', [SavedFilterController::class, 'update'])->whereNumber('id');
    Route::delete('/saved-filters/{id}', [SavedFilterController::class, 'destroy'])->whereNumber('id');

    Route::get('/contacts/{contact}/personal-data', [PersonalDataController::class, 'show']);
    Route::post('/contacts/{contact}/personal-data/copy', [PersonalDataController::class, 'copy']);
    Route::put('/contacts/{contact}/personal-data/offers', [PersonalDataController::class, 'offers']);
    Route::post('/contacts/{contact}/personal-data/later', [PersonalDataController::class, 'later']);
    Route::delete('/contacts/{contact}/personal-data/later', [PersonalDataController::class, 'notLater']);
    Route::post('/contacts/{contact}/personal-data/erase', [PersonalDataController::class, 'erase']);
    Route::get('/personal-data', [PersonalDataController::class, 'index']);
    Route::post('/personal-data/keep', [PersonalDataController::class, 'keep']);
    Route::post('/personal-data/anonymize', [PersonalDataController::class, 'anonymize']);
    Route::get('/personal-data/register', [RegisterController::class, 'index']);
    Route::get('/personal-data/register/pdf', [RegisterController::class, 'pdf']);
    Route::put('/personal-data/register/{company}', [RegisterController::class, 'update']);
    Route::put('/personal-data/durations', [PersonalDataController::class, 'durations']);

    Route::get('/requests', [TravelRequestController::class, 'index']);
    Route::post('/requests', [TravelRequestController::class, 'store']);
    Route::post('/requests/bulk', [TravelRequestController::class, 'bulk']);
    Route::patch('/requests/{travelRequest}', [TravelRequestController::class, 'update']);
    Route::post('/requests/{travelRequest}/stage', [TravelRequestController::class, 'stage']);
    Route::delete('/requests/{travelRequest}', [TravelRequestController::class, 'destroy']);
    Route::delete('/requests/{travelRequest}/voyage', [VoyageController::class, 'request']);

    Route::get('/quotes', [QuoteController::class, 'index']);
    Route::post('/quotes', [QuoteController::class, 'start']);
    Route::post('/quotes/bulk', [QuoteController::class, 'bulk']);
    Route::get('/quotes/clients', [QuoteController::class, 'clients']);
    Route::post('/requests/{travelRequest}/quote', [QuoteController::class, 'store']);
    Route::get('/quotes/{quote}', [QuoteController::class, 'show']);
    Route::put('/quotes/{quote}', [QuoteController::class, 'update']);
    Route::delete('/quotes/{quote}', [QuoteController::class, 'destroy']);
    Route::get('/quotes/{quote}/pdf', [QuoteController::class, 'pdf']);
    Route::post('/quotes/{quote}/sent', [QuoteController::class, 'sent']);
    Route::post('/quotes/{quote}/accept', [QuoteController::class, 'accept']);
    Route::post('/quotes/{quote}/refuse', [QuoteController::class, 'refuse']);
    Route::post('/quotes/{quote}/version', [QuoteController::class, 'version']);

    Route::get('/products', [ProductController::class, 'index']);
    Route::post('/products', [ProductController::class, 'store']);
    Route::post('/products/bulk', [ProductController::class, 'bulk']);
    Route::put('/products/{product}', [ProductController::class, 'update']);

    Route::get('/imports', [ImportController::class, 'index']);
    Route::post('/imports', [ImportController::class, 'store']);
    Route::post('/imports/check', [ImportController::class, 'check']);
    Route::get('/imports/{import}/undo', [ImportController::class, 'undoing']);
    Route::post('/imports/{import}/undo', [ImportController::class, 'undo']);

    Route::get('/departures', [DepartureController::class, 'index']);
    Route::get('/trip-files', [TripFileController::class, 'index']);
    Route::post('/trip-files', [TripFileController::class, 'store']);
    Route::post('/trip-files/bulk', [TripFileController::class, 'bulk']);
    Route::get('/trip-files/{tripFile}', [TripFileController::class, 'show']);
    Route::put('/trip-files/{tripFile}', [TripFileController::class, 'update']);
    Route::delete('/trip-files/{tripFile}/voyage', [VoyageController::class, 'file']);
    Route::post('/trip-files/{tripFile}/cancel', [TripFileController::class, 'cancel']);
    Route::post('/trip-files/{tripFile}/resume', [TripFileController::class, 'resume']);
    Route::post('/trip-files/{tripFile}/refund', [TripFileController::class, 'refund']);
    Route::post('/trip-files/{tripFile}/payments', [TripFileController::class, 'addPayment']);
    Route::put('/trip-files/{tripFile}/payments/{payment}', [TripFileController::class, 'updatePayment']);
    Route::delete('/trip-files/{tripFile}/payments/{payment}', [TripFileController::class, 'deletePayment']);
    Route::post('/trip-files/{tripFile}/travelers', [TripFileController::class, 'addTraveler']);
    Route::patch('/trip-files/{tripFile}/travelers/{traveler}', [TripFileController::class, 'updateTraveler']);
    Route::delete('/trip-files/{tripFile}/travelers/{traveler}', [TripFileController::class, 'removeTraveler']);
    Route::post('/trip-files/{tripFile}/travelers/{traveler}/passport', [TripFileController::class, 'passport']);

    Route::post('/trip-files/{tripFile}/partners', [TripFileController::class, 'addPartner']);
    Route::put('/trip-files/{tripFile}/partners/{partner}', [TripFileController::class, 'setPartner']);
    Route::delete('/trip-files/{tripFile}/partners/{partner}', [TripFileController::class, 'removePartner']);

    Route::post('/trip-files/{tripFile}/uploads/{uid}/{part}', [DocumentController::class, 'part'])->whereNumber('part');
    Route::post('/trip-files/{tripFile}/documents', [DocumentController::class, 'store']);
    Route::put('/trip-files/{tripFile}/documents/record', [DocumentController::class, 'record']);
    Route::post('/trip-files/{tripFile}/documents/change', [DocumentController::class, 'change']);
    Route::patch('/trip-files/{tripFile}/documents/{document}', [DocumentController::class, 'update']);
    Route::get('/trip-files/{tripFile}/documents/{document}/file', [DocumentController::class, 'file']);

    Route::get('/messages', [SiteMessageController::class, 'index']);
    Route::post('/messages/bulk', [SiteMessageController::class, 'bulk']);
    Route::patch('/messages/{message}', [SiteMessageController::class, 'update']);
    Route::delete('/messages/{message}', [SiteMessageController::class, 'destroy']);
    Route::post('/messages/{message}/request', [SiteMessageController::class, 'convert']);

    Route::get('/commissions', [ApporteurController::class, 'mine']);
    Route::get('/apporteurs', [ApporteurController::class, 'index']);
    Route::post('/apporteurs', [ApporteurController::class, 'store']);
    Route::post('/apporteurs/activate', [ApporteurController::class, 'activate']);
    Route::get('/apporteurs/{apporteur}', [ApporteurController::class, 'show']);
    Route::put('/apporteurs/{apporteur}', [ApporteurController::class, 'update']);
    Route::post('/apporteurs/{apporteur}/access', [ApporteurController::class, 'access']);
    Route::post('/apporteurs/{apporteur}/payouts', [ApporteurController::class, 'pay']);
    Route::delete('/apporteurs/{apporteur}/payouts/{payout}', [ApporteurController::class, 'unpay']);

    Route::get('/partners', [PartnerController::class, 'index']);
    Route::post('/partners', [PartnerController::class, 'store']);
    Route::post('/partners/bulk', [PartnerController::class, 'bulk']);
    Route::get('/partners/{partner}', [PartnerController::class, 'show']);
    Route::put('/partners/{partner}', [PartnerController::class, 'update']);
    Route::get('/partners/{partner}/linkable', [PartnerController::class, 'linkable']);
    Route::post('/partners/{partner}/contacts', [PartnerController::class, 'addContact']);
    Route::put('/partners/{partner}/contacts/{contact}', [PartnerController::class, 'updateContact']);
    Route::delete('/partners/{partner}/contacts/{contact}', [PartnerController::class, 'removeContact']);

    Route::get('/reports', [ReportController::class, 'show']);
    Route::get('/reports/lines', [ReportController::class, 'lines']);
    Route::get('/reports/export', [ReportController::class, 'export']);
    Route::post('/reports/ask', [ReportController::class, 'ask']);

    Route::get('/newsletter', [NewsletterController::class, 'index']);
    Route::get('/newsletter/export', [NewsletterController::class, 'export']);
    Route::post('/newsletter/delete', [NewsletterController::class, 'destroy']);

    Route::get('/tours', [TourController::class, 'show']);
    Route::put('/tours', [TourController::class, 'update']);
    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::post('/notifications/read', [NotificationController::class, 'read']);
    Route::put('/notifications/choices', [NotificationController::class, 'choices']);

    Route::get('/email-templates', [EmailTemplateController::class, 'index']);
    Route::put('/email-templates/{key}', [EmailTemplateController::class, 'update']);

    Route::get('/bank-account', [BankAccountController::class, 'show']);
    Route::put('/bank-account', [BankAccountController::class, 'update']);
    Route::post('/bank-account/told/{contact}', [BankAccountController::class, 'told']);

    Route::get('/backups/status', [BackupController::class, 'status']);
    Route::get('/backups', [BackupController::class, 'index']);
    Route::post('/backups', [BackupController::class, 'start']);
    Route::get('/backups/sheet', [BackupController::class, 'sheet']);
    Route::post('/backups/key', [BackupController::class, 'key']);
    Route::get('/backups/erased', [BackupController::class, 'erased']);
    Route::post('/backups/recover', [BackupController::class, 'recover']);
    Route::post('/backups/return', [BackupController::class, 'continueReturn']);
    Route::post('/backups/{backup}/advance', [BackupController::class, 'advance'])->whereNumber('backup');
    Route::post('/backups/{backup}/trial', [BackupController::class, 'trial'])->whereNumber('backup');
    Route::get('/backups/{backup}/losses', [BackupController::class, 'losses'])->whereNumber('backup');
    Route::post('/backups/{backup}/return', [BackupController::class, 'beginReturn'])->whereNumber('backup');
    Route::get('/backups/{backup}/file', [BackupController::class, 'file'])->whereNumber('backup');

    Route::get('/tasks', [TaskController::class, 'index']);
    Route::post('/tasks', [TaskController::class, 'store']);
    Route::put('/tasks/{task}', [TaskController::class, 'update']);
    Route::delete('/tasks/{task}', [TaskController::class, 'destroy']);
    Route::post('/tasks/{task}/complete', [TaskController::class, 'complete']);
    Route::post('/tasks/{task}/reopen', [TaskController::class, 'reopen']);
});
