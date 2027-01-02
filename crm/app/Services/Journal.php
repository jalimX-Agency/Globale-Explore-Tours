<?php

namespace App\Services;

use App\Enums\ContactSource;
use App\Enums\RequestStage;
use App\Enums\Role;
use App\Enums\TripFileStatus;
use App\Models\ActivityLog;
use App\Models\Apporteur;
use App\Models\Backup;
use App\Models\CommissionPayout;
use App\Models\Contact;
use App\Models\Partner;
use App\Models\Product;
use App\Models\Quote;
use App\Models\TravelRequest;
use App\Models\TripFile;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * La page Journal (6.11) : choisir les lignes, et dire chacune en français.
 *
 * Une action nouvelle s'ajoute à ACTIONS ; sans cela elle s'affiche quand même, par son nom technique.
 */
class Journal
{
    /** clients, voyages et argent, ouvert ou exporté, suppressions, accès et réglages */
    public const KINDS = ['clients', 'voyages', 'consultations', 'suppressions', 'acces'];

    /** Faites par le calendrier, même quand c'est l'ouverture d'une page qui les déclenche. */
    private const AUTOMATIC = ['trip.passports_purged', 'contact.passports_purged', 'trip.status'];

    /** Faites en même temps sur plusieurs fiches, elles se lisent en une ligne. {n} : combien. */
    private const TOGETHER = [
        'contact.archived' => 'a archivé {n fiches}', 'contact.restored' => 'a restauré {n fiches}', 'contact.deleted' => 'a supprimé définitivement {n fiches client}',
        'contact.attributed' => 'a changé l\'apporteur de {n clients}', 'contact.recovered' => 'a repris {n clients} dans une sauvegarde',
        'contact.erased' => 'a effacé les données de {n personnes}', 'contact.anonymized' => 'a anonymisé {n clients}', 'contact.kept' => 'a gardé un an de plus {n fiches}',
        'contact.tagged' => 'a changé les étiquettes de {n fiches}',
        'request.deleted' => 'a supprimé {n demandes}', 'request.updated' => 'a modifié {n demandes}', 'request.stage' => 'a changé l\'étape de {n demandes}',
        'quote.deleted' => 'a supprimé {n brouillons de devis}', 'quote.erased' => 'a supprimé {n devis}', 'trip.deleted' => 'a supprimé {n dossiers}', 'trip.assigned' => 'a confié {n dossiers}',
        'message.deleted' => 'a supprimé {n messages du site}', 'partner.archived' => 'a archivé {n agences}', 'partner.restored' => 'a restauré {n agences}', 'partner.deleted' => 'a supprimé {n agences}',
        'product.deleted' => 'a supprimé {n prestations}', 'product.restored' => 'a remis {n prestations}',
        'user.signed_out' => 'a déconnecté {n personnes}',
    ];

    /** action => [famille, étiquette, phrase]. {s} : la fiche ; {name}, {amount}… : ce que la ligne a gardé. */
    private const ACTIONS = [
        'contact.created' => ['clients', null, 'a créé la fiche de {s}'],
        'contact.updated' => ['clients', null, 'a modifié la fiche de {s}'],
        'contact.tagged' => ['clients', null, 'a changé les étiquettes de {s}'],
        'contact.preferences' => ['clients', null, 'a noté les préférences de {s}'],
        'tag.renamed' => ['clients', null, 'a renommé une étiquette en {name}'],
        'tag.removed' => ['clients', null, 'a retiré l\'étiquette {name} de {n fiche}'],
        'contact.archived' => ['clients', null, 'a archivé {s}'],
        'contact.restored' => ['clients', null, 'a restauré {s}'],
        'contact.attributed' => ['clients', null, 'a {to} {s}{by}'],
        'contact.offers_refused' => ['clients', null, 'a noté que {s} ne veut plus d\'offres'],
        'contact.offers_allowed' => ['clients', null, 'a de nouveau permis les offres à {s}'],
        'contact.erasure_asked' => ['clients', 'RGPD', 'a noté une demande d\'effacement de {s}, rappel le {until}'],
        'contact.kept' => ['clients', 'RGPD', 'a gardé {s} jusqu\'au {until}'],
        'import.created' => ['clients', 'Import', 'a importé le fichier {s}'],
        'contact.recovered' => ['clients', null, 'a repris {s} dans une sauvegarde'],
        'request.created' => ['clients', null, 'a ajouté une demande pour {s}'],
        'request.created_with_quote' => ['clients', null, 'a ajouté une demande pour {s}'],
        'request.updated' => ['clients', null, 'a modifié la demande de {s}'],
        'request.stage' => ['clients', null, 'a changé l\'étape de {s}'],

        'quote.created' => ['voyages', null, 'a créé le devis {s}'],
        'quote.version' => ['voyages', null, 'a créé une nouvelle version du devis {s}'],
        'quote.updated' => ['voyages', null, 'a modifié le devis {s}'],
        'quote.emailed' => ['voyages', null, 'a envoyé par email le devis {s}'],
        'quote.marked_sent' => ['voyages', null, 'a marqué envoyé le devis {s}'],
        'quote.accepted' => ['voyages', null, 'a noté accepté le devis {s}'],
        'quote.refused' => ['voyages', null, 'a noté refusé le devis {s}'],
        'trip.created' => ['voyages', null, 'a créé le dossier {s}'],
        'trip.updated' => ['voyages', null, 'a modifié le dossier {s}'],
        'trip.status' => ['voyages', null, 'a changé l\'état du dossier {s}'],
        'trip.assigned' => ['voyages', null, 'a confié le dossier {s}{owner}'],
        'trip.resumed' => ['voyages', null, 'a repris le dossier annulé {s}'],
        'trip.refunded' => ['voyages', null, 'a noté un remboursement de {refund} sur le dossier {s}'],
        'trip.refund_undone' => ['voyages', null, 'a remis à faire le remboursement du dossier {s}'],
        'trip.partner_linked' => ['voyages', null, 'a relié l\'agence {name} au dossier {s}'],
        'trip.partner_removed' => ['voyages', null, 'a retiré l\'agence {name} du dossier {s}'],
        'payment.added' => ['voyages', null, 'a noté un paiement de {amount} sur le dossier {s}'],
        'payment.updated' => ['voyages', null, 'a corrigé un paiement du dossier {s}'],
        'traveler.added' => ['voyages', null, 'a ajouté un voyageur au dossier {s}'],
        'traveler.updated' => ['voyages', null, 'a modifié un voyageur du dossier {s}'],
        'traveler.restored' => ['voyages', null, 'a remis {name} dans le dossier {s}'],
        'document.added' => ['voyages', null, 'a ajouté {files} au dossier {s}'],
        'document.replaced' => ['voyages', null, 'a remplacé {files} dans le dossier {s}'],
        'document.restored' => ['voyages', null, 'a remis {files} dans le dossier {s}'],
        'document.moved' => ['voyages', null, 'a rangé {files} dans le dossier {s}'],
        'document.returned' => ['voyages', null, 'a remis {files} sur la fiche de {s}'],
        'commission.paid' => ['voyages', null, 'a noté un versement de {amount} à {s}'],
        'commission.unpaid' => ['voyages', 'Sensible', 'a annulé un versement de {amount} à {s}'],
        'partner.created' => ['voyages', null, 'a créé l\'agence {s}'],
        'partner.updated' => ['voyages', null, 'a modifié l\'agence {s}'],
        'partner.archived' => ['voyages', null, 'a archivé l\'agence {s}'],
        'partner.restored' => ['voyages', null, 'a restauré l\'agence {s}'],
        'product.created' => ['voyages', null, 'a ajouté la prestation {s}'],
        'product.updated' => ['voyages', null, 'a modifié la prestation {s}'],
        'product.restored' => ['voyages', null, 'a remis la prestation {s}'],

        'traveler.passport_viewed' => ['consultations', 'Passeport', 'a affiché le passeport de {name}, dossier {s}'],
        'document.passport_viewed' => ['consultations', 'Passeport', 'a ouvert la copie du passeport de {name}, dossier {s}'],
        'figures.viewed' => ['consultations', 'Consultation', 'a consulté {what}'],
        'report.exported' => ['consultations', 'Export', 'a exporté les rapports du {period}'],
        'report.requested' => ['consultations', null, 'a demandé un rapport à la direction'],
        'contact.exported' => ['consultations', 'RGPD', 'a préparé une copie des données de {s}'],
        'newsletter.exported' => ['consultations', 'Export', 'a exporté {n adresse} de la newsletter'],
        'journal.exported' => ['consultations', 'Export', 'a exporté {n ligne} du journal'],
        'backup.downloaded' => ['consultations', 'Export', 'a téléchargé une sauvegarde complète'],

        'contact.erased' => ['suppressions', 'RGPD', 'a effacé toutes les données du client {s}, {why}'],
        'contact.anonymized' => ['suppressions', 'RGPD', 'a effacé le nom et les coordonnées de {s}, {why}'],
        'contact.deleted' => ['suppressions', 'Suppression', 'a supprimé définitivement la fiche client {s}'],
        'request.deleted' => ['suppressions', 'Suppression', 'a supprimé une demande'],
        'quote.deleted' => ['suppressions', 'Suppression', 'a supprimé le brouillon du devis {s}'],
        'quote.erased' => ['suppressions', 'Suppression', 'a supprimé le devis {s}'],
        'trip.deleted' => ['suppressions', 'Suppression', 'a supprimé le dossier {s}'],
        'trip.cancelled' => ['suppressions', 'Annulation', 'a annulé le dossier {s}'],
        'trip.passports_purged' => ['suppressions', null, 'a effacé les passeports du dossier {s}, 6 mois après le retour'],
        'contact.passports_purged' => ['suppressions', null, 'a effacé {n passeport} de la fiche de {s}, 6 mois sans voyage'],
        'payment.deleted' => ['suppressions', 'Suppression', 'a supprimé un paiement de {amount} du dossier {s}'],
        'traveler.removed' => ['suppressions', 'Suppression', 'a retiré {name} du dossier {s}'],
        'document.removed' => ['suppressions', 'Suppression', 'a supprimé {files} du dossier {s}'],
        'message.deleted' => ['suppressions', 'Suppression', 'a supprimé un message du site'],
        'import.cancelled' => ['suppressions', 'Annulation', 'a annulé l\'import du fichier {s}'],
        'newsletter.deleted' => ['suppressions', 'Suppression', 'a supprimé {n adresse} de la newsletter'],
        'partner.deleted' => ['suppressions', 'Suppression', 'a supprimé l\'agence {s}'],
        'product.deleted' => ['suppressions', 'Suppression', 'a supprimé la prestation {s}'],

        'user.created' => ['acces', 'Sensible', 'a ouvert un accès à {s}'],
        'user.updated' => ['acces', 'Sensible', 'a modifié le compte de {s}'],
        'user.invited' => ['acces', null, 'a envoyé un nouveau lien d\'accès à {s}'],
        'user.enabled' => ['acces', 'Sensible', 'a rouvert l\'accès de {s}'],
        'user.disabled' => ['acces', 'Sensible', 'a coupé l\'accès de {s}'],
        'user.password' => ['acces', null, 'a changé son mot de passe'],
        'user.password_forgotten' => ['acces', null, 'a demandé un nouveau mot de passe'],
        'user.two_factor_on' => ['acces', null, 'a activé sa double vérification'],
        'user.two_factor_email' => ['acces', null, 'confirme maintenant ses connexions avec un code reçu par email'],
        'user.two_factor_off' => ['acces', 'Sensible', 'a désactivé sa double vérification'],
        'user.two_factor_reset' => ['acces', 'Sensible', 'a réinitialisé la double vérification de {s}'],
        'user.recovery_codes' => ['acces', null, 'a refait ses codes de secours'],
        'user.recovery_code_used' => ['acces', 'Sensible', 'est entré(e) avec un code de secours'],
        'user.signed_out' => ['acces', null, 'a déconnecté {s} de ses appareils'],
        'apporteur.created' => ['acces', null, 'a créé l\'apporteur {s}'],
        'apporteur.updated' => ['acces', 'Sensible', 'a modifié l\'apporteur {s}'],
        'apporteur.invited' => ['acces', null, 'a envoyé un lien d\'accès à {s}'],
        'apporteur.enabled' => ['acces', 'Sensible', 'a réactivé l\'apporteur {s}'],
        'apporteur.disabled' => ['acces', 'Sensible', 'a désactivé l\'apporteur {s}'],
        'bank_account.updated' => ['acces', 'Sensible', 'a changé le compte bancaire de l\'agence'],
        'email_template.updated' => ['acces', null, 'a modifié un modèle d\'email'],
        'register.updated' => ['acces', 'Sensible', 'a modifié {name} dans le registre des données'],
        'retention.updated' => ['acces', 'Sensible', 'a changé la durée de conservation des fiches'],
        'backup.key_checked' => ['acces', null, 'a vérifié la clé des sauvegardes'],
        'backup.returned' => ['acces', 'Sensible', 'a ramené le CRM à la copie du {copy}'],
    ];

    /** La même action, sur la fiche d'un client et pas encore dans un voyage. */
    private const ON_RECORD = [
        'document.added' => 'a ajouté {files} à la fiche de {s}', 'document.restored' => 'a remis {files} sur la fiche de {s}', 'document.removed' => 'a supprimé {files} de la fiche de {s}',
        'document.passport_viewed' => 'a ouvert la copie du passeport de {name}, fiche de {s}',
    ];

    private const WHAT = ['accueil' => 'le chiffre d\'affaires (vue d\'ensemble)', 'rapports' => 'les rapports', 'commissions' => 'les commissions des apporteurs'];

    private const FIELDS = [
        'civility' => 'Civilité', 'first_name' => 'Prénom', 'last_name' => 'Nom', 'name' => 'Nom', 'prospect' => 'Prospect (ans)', 'client' => 'Client (ans)', 'email' => 'Email', 'phone' => 'Téléphone', 'whatsapp' => 'WhatsApp',
        'address' => 'Adresse', 'country' => 'Pays', 'nationality' => 'Nationalité', 'language' => 'Langue', 'source' => 'Arrivé par', 'apporteur_id' => 'Apporteur', 'notes' => 'Notes', 'note' => 'Note', 'tags' => 'Étiquettes',
        'destination' => 'Destination', 'budget_cents' => 'Budget', 'desired_start' => 'Départ souhaité', 'desired_end' => 'Retour souhaité', 'travelers_count' => 'Voyageurs',
        'next_follow_up_at' => 'Prochaine relance', 'stage' => 'Étape', 'status' => 'État', 'total_cents' => 'Prix', 'departure_on' => 'Départ', 'return_on' => 'Retour',
        'amount_cents' => 'Montant', 'received_on' => 'Reçu le', 'method' => 'Moyen', 'role' => 'Rôle', 'commission_rate_bp' => 'Commission',
        'price_cents' => 'Prix de vente', 'type' => 'Type', 'unit' => 'Compté', 'vat_rate' => 'TVA', 'conditions' => 'Conditions', 'runs_trips' => 'Organise des voyages', 'sends_clients' => 'Envoie des clients', 'iban' => 'IBAN', 'bic' => 'BIC', 'holder' => 'Titulaire', 'agreed_on' => 'Accord signé', 'bank' => 'Banque',
    ];

    // ---- Choisir ------------------------------------------------------------------------------------------------

    /** @param  array{q?: ?string, person?: ?string, kind?: ?string, days?: ?int}  $f */
    public static function query(array $f): Builder
    {
        $days = min((int) ($f['days'] ?? 30) ?: 30, 366);
        $from = $days >= 365 ? now()->subMonths(ActivityLog::MONTHS) : today()->subDays($days - 1);
        $query = ActivityLog::query()->where('created_at', '>=', $from);

        if ($kind = $f['kind'] ?? null) {
            $query->whereIn('action', array_keys(array_filter(self::ACTIONS, fn ($a) => $a[0] === $kind)));
        }
        $of = fn (string $type) => (new $type)->getMorphClass();
        match (true) {
            blank($f['person'] ?? null) => null,
            $f['person'] === 'site' => $query->whereNull('user_id')->whereIn('action', ['contact.created', 'request.created']),
            $f['person'] === 'auto' => $query->where(fn ($q) => $q->whereIn('action', self::AUTOMATIC)
                ->orWhere(fn ($w) => $w->whereNull('user_id')->whereNotIn('action', ['contact.created', 'request.created'])->where(fn ($x) => $x->whereNull('subject_type')->orWhere('subject_type', '!=', $of(User::class))))),
            default => $query->whereNotIn('action', self::AUTOMATIC)->where(fn ($q) => $q->where('user_id', (int) $f['person'])
                // Avant d'être entrée, la personne n'est pas encore connue : la ligne parle d'elle.
                ->orWhere(fn ($w) => $w->whereNull('user_id')->where('subject_type', $of(User::class))->where('subject_id', (int) $f['person']))),
        };

        $term = trim(mb_substr((string) ($f['q'] ?? ''), 0, 100));
        foreach (Contact::looksLikePhone($term) ? [$term] : (preg_split('/\s+/', $term, -1, PREG_SPLIT_NO_EMPTY) ?: []) as $word) {
            $query->where(fn ($q) => self::mention($q, $word));
        }

        return $query;
    }

    /** Une ligne parle de ce mot par son auteur, par ce qu'elle dit, ou par la fiche qu'elle concerne. */
    private static function mention(Builder $q, string $word): void
    {
        $plain = Contact::searchable($word);
        $like = '%'.addcslashes($plain, '%_\\').'%';
        $named = fn ($list) => $list->filter(fn ($m) => str_contains(Contact::searchable($m->name), $plain))->modelKeys();
        $users = $named(User::query()->get(['id', 'name']));
        $contacts = Contact::query()->select('id')->when(! ctype_digit($word) || Contact::looksLikePhone($word), fn ($c) => $c->search($word), fn ($c) => $c->whereKey((int) $word));
        $clients = Contact::query()->select('id')->search($word);
        $about = fn (string $model, $ids) => $q->orWhere(fn ($w) => $w->where('subject_type', (new $model)->getMorphClass())->whereIn('subject_id', $ids));

        $said = array_keys(array_filter(self::ACTIONS, fn ($a) => str_contains(Contact::searchable(preg_replace('/\{[^}]*\}/', '', $a[2]).' '.$a[1]), $plain)));
        $q->whereIn('action', $said)->orWhere(fn ($w) => $w->whereIn('user_id', $users)->whereNotIn('action', self::AUTOMATIC));
        // Le numéro d'une fiche effacée : c'est tout ce que le journal en a gardé.
        ctype_digit($word) && strlen($word) < 10 ? $about(Contact::class, [(int) $word]) : null;
        $about(Contact::class, $contacts);
        $about(User::class, $users);
        $about(Apporteur::class, $people = $named(Apporteur::query()->get(['id', 'name'])));
        $about(CommissionPayout::class, CommissionPayout::query()->select('id')->whereIn('apporteur_id', $people));
        $about(Partner::class, $named(Partner::query()->get(['id', 'name'])));
        $about(Product::class, $named(Product::withTrashed()->get(['id', 'name'])));
        if (! ctype_digit($word) || Contact::looksLikePhone($word)) {
            $about(TravelRequest::class, TravelRequest::query()->select('id')->whereIn('contact_id', $clients));
            $about(Quote::class, Quote::query()->select('id')->whereIn('travel_request_id', TravelRequest::query()->select('id')->whereIn('contact_id', $clients)));
        }
        $about(TripFile::class, TripFile::query()->select('id')->search($word));
        $about(Quote::class, Quote::query()->select('id')->whereRaw("lower(reference) like ? escape '\\'", [$like]));
        // Une fiche supprimée ne laisse que son numéro, écrit dans la ligne.
        $q->orWhere(fn ($w) => $w->whereIn('action', ['quote.erased', 'quote.deleted', 'trip.deleted'])->whereRaw("lower(cast(after as text)) like ? escape '\\'", [$like]));
    }

    // ---- Dire ---------------------------------------------------------------------------------------------------

    /** @var array<string, Collection<int, Model>> */
    private array $subjects = [];

    /** @var Collection<int, string> */
    private Collection $names;

    /** @var Collection<int, string> */
    private Collection $apporteurs;

    /** @var Collection<int, Carbon> les copies où une fiche effacée peut encore se reprendre */
    private Collection $copies;

    /** @param  Collection<int, ActivityLog>  $logs */
    public function __construct(private Collection $logs)
    {
        $with = [TravelRequest::class => ['contact'], CommissionPayout::class => ['apporteur']];
        foreach ([Contact::class, TravelRequest::class, Quote::class, TripFile::class, User::class, Apporteur::class, Partner::class, CommissionPayout::class] as $model) {
            $type = (new $model)->getMorphClass();
            $ids = $logs->where('subject_type', $type)->pluck('subject_id')->unique();
            $this->subjects[$type] = $ids->isEmpty() ? collect() : $model::query()->with($with[$model] ?? [])->whereKey($ids)->get()->keyBy('id');
        }
        $this->names = User::query()->pluck('name', 'id');
        $this->apporteurs = Apporteur::query()->pluck('name', 'id');
        $this->copies = $logs->contains('action', 'contact.deleted') ? Backup::query()->complete()->latest('taken_at')->pluck('taken_at') : collect();
    }

    /** Les lignes, celles d'une même sélection réunies en une. */
    public function lines(): array
    {
        $groups = [];
        foreach ($this->logs as $l) {
            $last = array_key_last($groups);
            $first = $last === null ? null : $groups[$last][0];
            $same = $first && isset(self::TOGETHER[$l->action]) && $l->action === $first->action && $l->user_id === $first->user_id
                && abs(end($groups[$last])->created_at->diffInSeconds($l->created_at)) <= 2;
            $same ? $groups[$last][] = $l : $groups[] = [$l];
        }

        return array_map(fn (array $g) => count($g) > 1 ? $this->together($g) : $this->line($g[0]), $groups);
    }

    public function line(ActivityLog $l): array
    {
        [$kind, $tag] = self::ACTIONS[$l->action] ?? ['acces', null];

        return [
            'ids' => [$l->id], 'at' => $l->created_at->toIso8601String(), 'by' => $this->author($l), 'kind' => $kind, 'tag' => $tag,
            'text' => $this->sentence($l), 'link' => $this->link($l), 'changes' => $this->changes($l), 'note' => $this->note($l), 'ip' => $l->ip,
            'items' => [], 'recover_until' => $l->action === 'contact.deleted' && ! $this->subject($l) ? $this->recoverable($l) : null,
        ];
    }

    private function together(array $g): array
    {
        $l = $g[0];
        $n = count($g);
        $texts = array_map(fn (ActivityLog $x) => ['label' => $this->label($x), 'link' => $this->link($x)], $g);

        return ['ids' => array_map(fn ($x) => $x->id, $g), 'link' => null, 'changes' => [], 'items' => $l->action === 'message.deleted' ? [] : $texts,
            'text' => self::split(preg_replace_callback('/\{n ([^}]+)\}/', fn ($m) => "\x01$n $m[1]\x01", self::TOGETHER[$l->action]))] + $this->line($l);
    }

    private function subject(ActivityLog $l): ?Model
    {
        return ($this->subjects[$l->subject_type] ?? null)?->get($l->subject_id);
    }

    private function author(ActivityLog $l): string
    {
        if (in_array($l->action, self::AUTOMATIC, true)) {
            return 'Automatique';
        }
        if ($l->user_id) {
            return $this->names[$l->user_id] ?? 'Ancien compte';
        }
        $s = $this->subject($l);

        return match (true) {
            $s instanceof User => $s->name, // à la connexion, ou par le lien reçu par email
            in_array($l->action, ['contact.created', 'request.created'], true) => 'Le site',
            default => 'Automatique',
        };
    }

    private function label(ActivityLog $l): string
    {
        $s = $this->subject($l);
        $a = $l->after ?? [];
        $client = fn (?Contact $c) => trim(($c?->first_name ?? '').' '.($c?->last_name ?? '')) ?: 'un client effacé';

        return match ($l->subject_type) {
            (new Contact)->getMorphClass() => $s && $l->action !== 'contact.deleted' ? $client($s) : (in_array($l->action, ['contact.deleted', 'contact.erased'], true) ? 'n° '.$l->subject_id : 'un client effacé (n° '.$l->subject_id.')'),
            (new TravelRequest)->getMorphClass() => $s ? $client($s->contact) : 'un client effacé',
            (new Quote)->getMorphClass() => $a['name'] ?? $s?->reference ?? $a['reference'] ?? 'supprimé depuis',
            (new TripFile)->getMorphClass() => $s?->reference ?? $a['reference'] ?? 'supprimé depuis',
            (new CommissionPayout)->getMorphClass() => $s?->apporteur?->name ?? $this->apporteurs[$a['apporteur_id'] ?? $l->before['apporteur_id'] ?? 0] ?? 'un apporteur',
            default => $s?->name ?? $a['name'] ?? $l->before['name'] ?? $a['reference'] ?? 'supprimé depuis',
        };
    }

    private function sentence(ActivityLog $l): array
    {
        if (! isset(self::ACTIONS[$l->action])) {
            return [$l->action];
        }
        $a = $l->after ?? [];
        $b = $l->before ?? [];
        $v = $a + $b;
        $bold = fn (string $s) => "\x01$s\x01";
        $day = fn (?string $d) => $d ? Carbon::parse($d)->timezone(config('app.timezone'))->format('d/m/Y') : '?';
        $to = $a['apporteur_id'] ?? null;

        return self::split(preg_replace_callback('/\{([a-z]+)( [^}]+)?\}/', fn ($m) => match ($m[1]) {
            's' => $bold($this->label($l)),
            'name' => $bold(($v['name'] ?? '') ?: 'une personne'),
            'amount' => $bold(self::euros($v['amount_cents'] ?? 0)),
            'refund' => $bold(self::euros($v['refund_cents'] ?? 0)),
            'files' => $bold(isset($v['count']) ? $v['count'].' documents' : (($v['name'] ?? '') ?: 'un document')),
            'to' => $to ? 'confié' : 'repris pour l\'agence',
            'by' => $to ? ' à '.($this->apporteurs[$to] ?? $a['name'] ?? 'un apporteur') : '',
            'owner' => filled($a['name'] ?? null) ? ' à '.$a['name'] : '',
            'what' => $l->subject_id ? 'les commissions de '.$bold($this->label($l)) : $bold(self::WHAT[$a['what'] ?? ''] ?? 'les chiffres'),
            'period' => $bold($day($a['from'] ?? null).' au '.$day($a['to'] ?? null)),
            'until' => $bold($day($a['until'] ?? null)),
            'why' => ($a['why'] ?? null) === 'delai' ? 'gardées assez longtemps' : 'à sa demande',
            'copy' => $bold($day($a['to'] ?? null)),
            'n' => $bold(($n = (int) ($a['count'] ?? 0)).$m[2].($n > 1 ? 's' : '')),
            default => $m[0],
        }, ($l->subject_type === (new Contact)->getMorphClass() ? self::ON_RECORD[$l->action] ?? null : null) ?? self::ACTIONS[$l->action][2]));
    }

    /** Un morceau sur deux est à mettre en gras. */
    private static function split(string $s): array
    {
        return explode("\x01", $s);
    }

    private function link(ActivityLog $l): ?array
    {
        $s = $this->subject($l);

        return match (true) {
            $s instanceof Contact => ['type' => 'contact', 'id' => $s->id],
            $s instanceof TravelRequest => ['type' => 'contact', 'id' => $s->contact_id],
            $s instanceof Quote => ['type' => 'quote', 'id' => $s->id],
            $s instanceof TripFile => ['type' => 'trip', 'id' => $s->id],
            $s instanceof Partner => ['type' => 'partner', 'id' => $s->id],
            $s instanceof Apporteur => ['type' => 'apporteur', 'id' => $s->id],
            $s instanceof CommissionPayout => ['type' => 'apporteur', 'id' => $s->apporteur_id],
            default => null,
        };
    }

    /** @return list<array{string, string, string}> champ, avant, après */
    private function changes(ActivityLog $l): array
    {
        $out = [];
        foreach (self::FIELDS as $key => $label) {
            $has = array_key_exists($key, $l->before ?? []) && array_key_exists($key, $l->after ?? []);
            if (! $has || $l->before[$key] == $l->after[$key]) {
                continue;
            }
            [$was, $is] = [$this->value($key, $l->before[$key], $l), $this->value($key, $l->after[$key], $l)];
            if ($was !== $is) {
                $out[] = [$label, $was, $is];
            }
        }

        return $out;
    }

    private function value(string $key, mixed $v, ActivityLog $l): string
    {
        if ($v === null || $v === '' || $v === []) {
            return '—';
        }
        $date = fn (string $f) => Carbon::parse($v)->timezone(config('app.timezone'))->format($f);

        return match (true) {
            is_bool($v) => $v ? 'Oui' : 'Non',
            $key === 'tags' => implode(', ', (array) $v),
            str_ends_with($key, '_cents') => self::euros((int) $v),
            $key === 'commission_rate_bp' => str_replace('.', ',', (string) ($v / 100)).' %',
            $key === 'next_follow_up_at' => $date('d/m/Y H:i'),
            str_ends_with($key, '_on'), str_starts_with($key, 'desired_') => $date('d/m/Y'),
            $key === 'apporteur_id' => $this->apporteurs[$v] ?? 'Un apporteur',
            $key === 'stage' => RequestStage::tryFrom($v)?->label() ?? $v,
            $key === 'status' => TripFileStatus::tryFrom($v)?->label() ?? $v,
            $key === 'role' => Role::tryFrom($v)?->label() ?? $v,
            $key === 'source' => ContactSource::tryFrom($v)?->label() ?? $v,
            $key === 'method' => ['virement' => 'Virement', 'carte' => 'Carte', 'especes' => 'Espèces', 'cheque' => 'Chèque'][$v] ?? $v,
            $key === 'unit' => 'Par '.$v,
            $key === 'vat_rate' => $v.' %',
            $key === 'type' => ['activite' => 'Activité', 'hebergement' => 'Hébergement'][$v] ?? Str::ucfirst($v),
            $key === 'language' => ['fr' => 'Français', 'en' => 'Anglais', 'es' => 'Espagnol'][$v] ?? $v,
            default => is_scalar($v) ? (string) $v : '…',
        };
    }

    private function note(ActivityLog $l): ?string
    {
        $a = $l->after ?? [];

        return match ($l->action) {
            'trip.cancelled', 'quote.refused', 'request.stage' => $a['reason'] ?? null,
            'report.requested' => $a['message'] ?? null,
            'import.created', 'import.cancelled' => $a['what'] ?? null,
            'quote.emailed' => isset($a['to']) ? 'Envoyé à '.$a['to'] : null,
            default => null,
        };
    }

    /** Jusqu'à quel jour la dernière copie d'avant l'effacement existe encore. */
    private function recoverable(ActivityLog $l): ?string
    {
        $until = $this->copies->first(fn ($at) => $at < $l->created_at)?->copy()->addDays(config('backups.keep_days'));

        return $until?->isFuture() ? $until->toDateString() : null;
    }

    private static function euros(int $cents): string
    {
        return number_format($cents / 100, $cents % 100 ? 2 : 0, ',', "\u{202f}")."\u{a0}€";
    }

    // ---- Exporter -----------------------------------------------------------------------------------------------

    public function sheet(): array
    {
        $rows = $this->logs->map(function (ActivityLog $l) {
            $x = $this->line($l);
            $said = array_map(fn ($c) => "$c[0] : $c[1] → $c[2]", $x['changes']);

            return [$l->created_at->toDateString(), $l->created_at->format('H:i'), $x['by'], Str::ucfirst(implode('', $x['text'])), implode(' ; ', array_filter([...$said, $x['note']])), $l->ip];
        })->values()->all();

        return ['key' => 'journal', 'name' => 'Journal', 'rows' => $rows,
            'columns' => [['Date', 'date'], ['Heure', 'text'], ['Personne', 'text'], ['Action', 'text'], ['Avant et après', 'text'], ['Adresse IP', 'text']]];
    }
}
