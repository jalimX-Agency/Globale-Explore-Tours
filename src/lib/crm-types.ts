export type Paginated<T> = { data: T[]; meta: { page: number; last_page: number; total: number } };

export type ContactRow = {
  id: number;
  civility: string | null;
  first_name: string | null;
  last_name: string;
  email: string | null;
  phone: string | null;
  country: string | null;
  language: string;
  source: string;
  state: "contact" | "prospect" | "client";
  stage: string | null;
  stage_label: string | null;
  destination: string | null;
  next_follow_up_at: string | null;
  request_id: number | null;
  /** The whole team's words on this person. Missing while an older CRM is still deployed. */
  tags?: string[];
};

/** `count` is for administrators only. */
export type Tag = { name: string; count?: number };

/** One tab of the list and its filters. */
export type FilterQuery = { filter: string; destination?: string; tag?: string; country?: string; source?: string };

export type SavedFilter = { id: number; name: string; query: FilterQuery; count: number };

export type FilterOptions = { destinations: string[]; tags: string[]; countries: string[]; sources: { value: string; label: string }[] };

export const TRIP_TYPES = ["Culture", "Nature et marche", "Plage", "Gastronomie", "Désert", "Safari", "Croisière"] as const;
export const SEASONS = ["Printemps", "Été", "Automne", "Hiver", "Vacances scolaires"] as const;

export type Preferences = {
  types?: string[];
  destinations?: string | null;
  seasons?: string[];
  /** Per person. */
  budget_cents?: number | null;
  travelers_count?: number | null;
  needs?: string | null;
};

export type TeamMember = { id: number; name: string; me: boolean };

export type ContactList = Paginated<ContactRow> & {
  meta: { counts: { all: number; prospects: number; clients: number; sans_relance: number; a_relancer: number; archives: number }; apporteur?: { id: number; name: string } | null; saved?: SavedFilter[] };
};

/** The languages clients are written to. */
export type Lang = "fr" | "en" | "es";

/** A message written from the CRM. */
export type LastMessage = { template: string; name: string; at: string };

export type HistoryEntry = { id: number | string; action: string; by: string | null; at: string | null; from: string | null; to: string | null; label?: string | null; note?: string | null; /** A message sent from here, unfolded on demand. */ message?: string | null; /** The trip it is about. */ about?: string | null };

export type TravelRequest = {
  id: number;
  contact_id?: number;
  stage: string;
  stage_label: string;
  destination: string | null;
  budget_cents: number | null;
  desired_start: string | null;
  desired_end: string | null;
  travelers_count: number | null;
  lost_reason: string | null;
  next_follow_up_at: string | null;
  notes: string | null;
  source: string;
  /** Added with its quote, not asked through the site. */
  created_with_quote: boolean;
  allowed_next: { value: string; label: string }[];
  created_at?: string;
  quotes?: QuoteSummary[]; // latest version first; only on a contact's own page
  last_message?: LastMessage | null;
};

export type ContactDetail = Omit<ContactRow, "stage" | "stage_label" | "destination" | "next_follow_up_at"> & {
  created_at: string | null;
  history: HistoryEntry[];
  whatsapp: string | null;
  address?: string | null;
  nationality: string | null;
  requests: TravelRequest[];
  archived: boolean;
  /** Missing while an older CRM is still deployed. */
  trip_files?: RecordTrip[];
  /** For administrators only. */
  brought_by?: BroughtBy;
  preferences?: Preferences | null;
  /** Missing while an older CRM is still deployed, like the two below. */
  documents?: ClientDocument[];
  documents_ready?: boolean;
  document_trips?: DocumentTrip[];
  /** Still to do for this client. An apporteur only gets their own. */
  tasks?: CrmTask[];
  /** Who a task can be given to. For administrators only. */
  team?: TeamMember[];
  /** Nobody is behind this record any more. */
  anonymized_at?: string | null;
  opted_out?: boolean;
  opted_out_at?: string | null;
  /** Asked for, not possible on that day. For administrators only. */
  erasure?: { asked_at: string; remind_on: string | null; possible: boolean } | null;
};

export type Dashboard = {
  active_prospects: number;
  clients: number;
  contacts: number;
  tasks_todo: number;
  missing_follow_up: number;
  by_stage: { value: string; label: string; count: number }[];
  // Everything due, then the coming week. The optional fields are missing while an older CRM is still deployed.
  upcoming_follow_ups: {
    id: number;
    contact_id: number;
    contact_name: string;
    phone?: string | null;
    whatsapp?: string | null;
    email?: string | null;
    destination?: string | null;
    stage_label: string;
    next_follow_up_at: string;
    overdue: boolean;
    /** Who follows this request; null when nobody does. */
    owner?: string | null;
  }[];
  follow_ups_due?: number; // people, not requests
  revenue_cents?: number; // only present for administrators
  my_commission_cents?: number; // only present for apporteurs
  /** For administrators only. */
  team?: TeamMember[];
  /** Late tasks of everyone else. */
  others_late?: number;
  /** The next three. Missing while an older CRM is still deployed. */
  departures?: Departure[];
};

/** What the website sent and nobody has dealt with yet. */
export type InboxCounts = { requests: number; messages: number };

export type CrmTask = { id: number; title: string; due_at: string | null; status: string; overdue_days: number; target?: NoticeTarget | null; owner_id?: number; owner?: string | null; /** Who gave it to its owner. */ by?: string | null; contact?: { id: number; name: string } | null; /** Typed by a person, not a reminder of the CRM. */ editable?: boolean; deletable?: boolean };

export const euros = (cents: number) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(cents / 100);

// The CRM's own time zone, so the server (UTC) and every browser name the same day.
const ZONE = "Europe/Paris";

export const frDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { timeZone: ZONE }) : "—");

/** Days from today to a date: 0 today, negative when it is behind us. */
export function daysUntil(iso: string): number {
  const day = (d: Date) => Date.parse(d.toLocaleDateString("sv-SE", { timeZone: ZONE }));
  return Math.round((day(new Date(iso)) - day(new Date())) / 86_400_000);
}

/** "Aujourd'hui", "Demain", "Dans 4 j", "En retard de 3 j": what a follow-up date means right now. */
export function followUpLabel(iso: string): { text: string; tone: "problem" | "warn" | "neutral" } {
  const diff = daysUntil(iso);
  if (diff < 0) return { text: `En retard de ${-diff} j`, tone: "problem" };
  if (diff === 0) return { text: "Aujourd'hui", tone: "warn" };
  if (diff === 1) return { text: "Demain", tone: "neutral" };
  return { text: diff <= 14 ? `Dans ${diff} j` : frDate(iso), tone: "neutral" };
}

/** The number wa.me needs, or null when it was written without its country code. */
export function whatsappNumber(phone: string | null | undefined): string | null {
  const compact = (phone ?? "").replace(/[^\d+]/g, "");
  const international = compact.startsWith("+") ? compact.slice(1) : compact.startsWith("00") ? compact.slice(2) : "";
  return international.length >= 8 ? international : null;
}

export const SOURCES = [
  { value: "site", label: "Site web" },
  { value: "email", label: "Email" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "telephone", label: "Téléphone" },
  { value: "apporteur", label: "Apporteur" },
  { value: "recommandation", label: "Recommandation" },
  { value: "autre", label: "Autre" },
] as const;

/** How a request typed by the team reached the agency. "site" is kept for what the client sent themselves. */
export const CHANNELS = [
  { value: "telephone", label: "Téléphone" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "Email" },
  { value: "autre", label: "Autre" },
];

const ORIGIN: Record<string, string> = {
  site: "Reçue du site", telephone: "Demandé par téléphone", whatsapp: "Demandé par WhatsApp", email: "Demandé par email",
  apporteur: "Par un apporteur", recommandation: "Par recommandation",
};

export const requestOrigin = (r: TravelRequest) =>
  [ORIGIN[r.source], r.created_with_quote && "ajouté avec le devis"].filter(Boolean).join(", ").replace(/^a/, "A");

/** "YYYY-MM-DD 09:00", `days` from today: the value behind the one-click follow-up buttons. */
export function inDays(days: number): string {
  return `${new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)} 09:00`;
}

export const STATE_LABEL = { contact: "Contact", prospect: "Prospect", client: "Client" } as const;

export type BoardCard = TravelRequest & { contact_id: number; contact_name: string };

export const STAGES = [
  { value: "nouveau", label: "Nouveau" },
  { value: "a_contacter", label: "À contacter" },
  { value: "en_discussion", label: "En discussion" },
  { value: "devis_envoye", label: "Devis envoyé" },
  { value: "gagne", label: "Gagné" },
  { value: "perdu", label: "Perdu" },
] as const;

export type QuoteStatus = "brouillon" | "envoye" | "accepte" | "refuse" | "expire";

/** Deposit now and the rest before the trip; `balance_due_on` is null when everything is due now. */
export type QuoteSchedule = { deposit_cents: number; balance_cents: number; balance_due_on: string | null };

export type QuoteSummary = {
  id: number;
  reference: string;
  version: number;
  status: QuoteStatus;
  subject: string;
  total_cents: number;
  valid_until: string;
  sent_at: string | null;
  closed_at: string | null;
  refusal_reason: string | null;
  schedule: QuoteSchedule | null;
};

export type QuoteLine = { label: string; quantity: number; unit_price_cents: number; vat_rate: number };

export type QuoteDetail = QuoteSummary & {
  is_latest: boolean;
  destination: string | null;
  departure_on: string | null;
  return_on: string | null;
  travelers_count: number | null;
  program: string | null;
  validity_days: number;
  issued_on: string;
  lines: QuoteLine[];
  client_name: string;
  /** Printed under the name: address, country, phone, email. */
  client_details: string | null;
  contact: { id: number; civility: string | null; last_name: string; name: string; email: string | null; phone: string | null; address: string | null; country: string | null; /** Missing while an older CRM is still deployed. */ language?: Lang };
  /** The proposed email, only for a draft. */
  mail?: { subject: string; message: string } | null;
  request: { id: number; stage: string; open: boolean; /** Deleting this draft removes the trip too. */ goes_with_draft: boolean };
  filename: string;
  has_bank_details: boolean;
};

export type QuoteRow = QuoteSummary & { contact_name: string; destination: string | null; to_follow_up: boolean };

export type QuoteList = Paginated<QuoteRow> & { meta: { counts: Record<string, number>; apporteur?: { id: number; name: string } | null; } };

/** One open trip of a client, and its quote when there is one. */
export type QuoteTrip = { request_id: number; destination: string | null; quote: { id: number; status: QuoteStatus } | null };

/** A client as "Pour quel client ?" lists them. */
export type QuoteClient = { id: number; name: string; reach: string | null; returning: boolean; trips: QuoteTrip[] };

export type SiteRequest = TravelRequest & {
  contact_id: number;
  contact_name: string;
  contact_email: string | null;
  contact_phone: string | null;
  created_at: string;
  /** A request with a quote is closed as lost, never deleted. */
  has_quote: boolean;
  /** The client already has a quote under way for another trip. */
  other_quote: { id: number; reference: string; status: QuoteStatus; destination: string | null } | null;
};

export type SiteMessage = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  subject: string | null;
  message: string;
  read: boolean;
  contact_id: number | null;
  received_at: string;
};

export type SiteMessageList = { data: SiteMessage[]; meta: { total: number; unread: number } };

/** An address left at the foot of the website. It counts once confirmed from the mailbox itself. */
export type Subscriber = {
  id: number;
  email: string;
  language: "fr" | "en" | "es";
  status: "confirmed" | "pending" | "unsubscribed";
  asked_at: string;
  confirmed_at: string | null;
  unsubscribed_at: string | null;
  /** The client who has this same address. */
  contact: { id: number; name: string } | null;
};

export type SubscriberList = { data: Subscriber[]; meta: { total: number } };

/** Deduced by the CRM from the travelers, the payments and the dates; nobody picks it. */
export type TripStatus = "en_attente" | "confirme" | "solde" | "termine" | "annule";

/** The one next thing to do on a trip file (crm/app/Models/TripFile.php, todo()). Worded in lib/trip.ts. */
export type TripTodo = {
  code: "deposit" | "balance_late" | "travelers" | "passport" | "balance" | "documents_missing" | "documents" | "ready" | "past" | "unpaid" | "finished" | "refund" | "cancelled" | "payment_unknown";
  tone: "late" | "warn" | "quiet";
  /** Travelers to complete, and passports that expire too soon. */
  missing: number;
  expiring: number;
  amount_cents?: number;
  all_now?: boolean;
  date?: string;
  traveler_id?: number;
  name?: string;
  /** Documents not sent yet, and whether the client already has others. */
  count?: number;
  some_sent?: boolean;
};

export type TripSummary = {
  id: number;
  reference: string;
  status: TripStatus;
  quote_id: number | null;
  travel_request_id: number | null;
  destination: string | null;
  departure_on: string | null;
  return_on: string | null;
  total_cents: number;
  paid_cents: number;
  travelers_count: number;
  travelers_done: number;
  todo: TripTodo;
  /** Recording what the client paid, or changing the price once sold, is for administrators: both can make a commission due. */
  can_pay?: boolean;
  /** Taken from an imported file that did not say what was paid: not a debt. */
  payment_unknown?: boolean;
};

export type Person = { id: number; name: string };

export type TripRow = TripSummary & { contact_name: string; owner: Person | null };

export type TripMissing = {
  code: "dates" | "payment" | "payment_unknown" | "deposit" | "balance_late" | "balance" | "travelers" | "passport_expired" | "passport" | "documents_missing" | "documents";
  /** `quiet`: good to know, nothing to do yet. */
  tone: "late" | "warn" | "quiet";
  amount_cents?: number;
  date?: string | null;
  count?: number;
  name?: string | null;
};

/** A trip file seen from its departure: everything still missing, not only the next step. */
export type Departure = {
  id: number;
  reference: string;
  client: string;
  phone: string | null;
  destination: string | null;
  departure_on: string | null;
  return_on: string | null;
  group: "away" | "week" | "month" | "later" | "undated";
  travelers: number;
  /** Those that run the trip on site. */
  agencies: string[];
  owner: Person | null;
  missing: TripMissing[];
};

export type ProductType = "circuit" | "excursion" | "activite" | "hebergement" | "transport" | "assistance";
export type ProductUnit = "personne" | "voyage" | "nuit";

/** Something sold often. A quote copies its name and price: changing it never changes a quote already written. */
export type Product = {
  id: number;
  name: string;
  type: ProductType;
  destination: string | null;
  /** Null: typed in each quote. */
  price_cents: number | null;
  unit: ProductUnit;
  vat_rate: number;
};

export type TripList = Paginated<TripRow> & { meta: { counts: Record<string, number>; people: Person[]; apporteur?: { id: number; name: string } | null; } };

export type TripTraveler = {
  id: number;
  first_name: string | null;
  last_name: string | null;
  birth_date: string | null;
  nationality: string | null;
  special_needs: string | null;
  passport_expires_on: string | null;
  /** The last two characters; the whole number is asked for on purpose, and that is logged. */
  passport_hint: string | null;
  complete: boolean;
  passport_short: boolean;
};

export type DocumentType = "billet" | "voucher" | "assurance" | "programme" | "passeport" | "contrat" | "preuve" | "facture" | "autre";

export type TripDocument = {
  id: number;
  type: DocumentType;
  name: string;
  ext: "pdf" | "jpg" | "png" | "webp";
  size: number;
  traveler_id: number | null;
  added_at: string;
  added_by: string | null;
  sent_at: string | null;
  /** The file was replaced after the client received it. */
  client_has_old: boolean;
  can_delete: boolean;
  /** It was on the client's record before the trip was sold. */
  from_record?: boolean;
};

/** Waiting on the client's record; for a passport, the traveler its name points to. */
export type RecordPaper = { id: number; type: DocumentType; name: string; ext: TripDocument["ext"]; traveler_id: number | null; added_at: string };

/** A document seen from the client's record: without a trip, or in one of them. */
export type ClientDocument = TripDocument & {
  trip_file_id: number | null;
  /** For a passport without a trip: the day it erases itself. `sold`: a trip keeps it longer; no day until that trip has dates. */
  kept: { until: string | null; sold: boolean } | null;
};

/** Where a document can be put. `passports`: false once back for six months. */
export type DocumentTrip = { id: number; name: string; passports: boolean; travelers: { id: number; first_name: string | null; last_name: string | null }[] };

export type PaymentMethod = "virement" | "carte" | "especes" | "cheque";

export type PaymentValues = { amount_cents: number; received_on: string; method: PaymentMethod; note: string | null };

/** "inconnu": an imported file said how much, not how. Read only: nobody can choose it. */
export type TripPayment = Omit<PaymentValues, "method"> & { id: number; method: PaymentMethod | "inconnu" };

/** What has been written to the client about a trip. Missing while an older CRM is still deployed. */
export type TripWritten = {
  /** False once the client's record is archived. */
  can_write?: boolean;
  /** Back for a week, everything paid, and nobody has written yet. */
  to_thank?: boolean;
  last_message?: LastMessage | null;
  /** When this person asked to be reminded. */
  remind_on?: string | null;
};

export type RecordTrip = TripSummary & TripWritten;

export type TripDetail = RecordTrip & {
  deposit_cents: number;
  /** Null when everything is due now. */
  balance_due_on: string | null;
  owner: Person | null;
  quote: { id: number; reference: string; version: number } | null;
  contact: { id: number; name: string; first_name: string | null; last_name: string; email: string | null; phone: string | null; whatsapp: string | null; anonymized?: boolean };
  travelers: TripTraveler[];
  payments: TripPayment[];
  /** Missing while an older CRM is still deployed. */
  documents?: TripDocument[];
  /** Missing while an older CRM is still deployed. An apporteur gets only those that run the trip. */
  partners?: TripPartner[];
  /** False until the private storage is connected. */
  documents_ready?: boolean;
  on_record?: RecordPaper[];
  cancel: { by: "client" | "agence"; reason: string; on: string | null; refund_cents: number; refunded_on: string | null } | null;
  /** What the terms of sale keep if the client cancels today; no percent when it is a flat fee. */
  terms: { days: number | null; percent: number | null; fee_cents: number };
  history: { id: number | string; label: string; message?: string | null; at: string | null; by: string | null }[];
};

/** What a partner agency does in a trip: runs it on site, or sent us the client. */
export type PartnerRole = "organise" | "envoie";

export type TripPartner = { id: number; name: string; country: string | null; role: PartnerRole; reference: string | null; urgent: { name: string; phone: string }[] };

export type PartnerContact = { id: number; name: string; job: string | null; phone: string | null; email: string | null; urgent: boolean };

export type Partner = { id: number; name: string; country: string | null; roles: PartnerRole[]; archived: boolean; contacts: PartnerContact[] };

export type PartnerRow = Partner & { trips: number; running: number };

export type PartnerTrip = {
  id: number; reference: string; client: string; destination: string | null; status: TripStatus;
  departure_on: string | null; return_on: string | null; role: PartnerRole; partner_reference: string | null;
};

export type PartnerDetail = Partner & { conditions: string | null; notes: string | null; running_trips: PartnerTrip[]; past_trips: PartnerTrip[] };

export type NoticeTarget = { type: "trip" | "contact"; id: number; quote?: number } | { type: "apporteur"; id: number } | { type: "messages" } | { type: "retention" };

/** Something that deserves attention, worked out by the CRM (crm/app/Services/Notices.php). */
export type Notice = {
  key: string;
  kind: string;
  title: string;
  detail: string;
  at: string;
  late: boolean;
  read: boolean;
  /** The button that opens the message to send. */
  action: string | null;
  target: NoticeTarget | null;
};

export type EmailChoices = { request: boolean; morning: boolean; late: boolean };

export type NoticeList = { data: Notice[]; unread: number; choices: EmailChoices };

export function noticeHref(target: NoticeTarget, write = false): string {
  if (target.type === "messages") return "/admin/crm/messages";
  if (target.type === "retention") return "/admin/reglages/donnees-personnelles";
  if (target.type === "apporteur") return `/admin/crm/apporteurs/${target.id}`;
  const page = `/admin/crm/${target.type === "trip" ? "dossiers" : "prospects"}/${target.id}`;
  return write ? `${page}?ecrire=${target.quote ? `devis-${target.quote}` : "1"}` : page;
}

/** What "Écrire à…" starts from (crm/app/Http/Controllers/Api/MessageController.php). */
export type ComposeContext = {
  contact: { id: number; name: string; first_name: string; email: string | null; phone: string | null; whatsapp: string | null; language: Lang };
  quote_id: number | null;
  trip_file_id: number | null;
  request_id?: number | null;
  subject: string | null;
  best: string | null;
  /** What can be attached: only what is meant for the client. */
  documents?: TripDocument[];
  templates: { key: string; name: string; texts: Record<Lang, { subject: string; message: string }>; sent_at: string | null }[];
  reminders: { options: { value: string; label: string }[]; default: string | null; optional: boolean };
};

export type TemplateText = { subject: string; body: string };

export type EmailTemplate = {
  key: string;
  name: string;
  when: string;
  group: string;
  automatic: boolean;
  texts: Record<Lang, TemplateText>;
  originals: Record<Lang, TemplateText>;
  updated_at: string | null;
  updated_by: string | null;
};

export type EmailTemplateList = { data: EmailTemplate[]; variables: string[]; review_link: string | null };

export type BankAccount = { iban: string; bic: string | null; holder: string; bank: string | null; updated_at: string | null; updated_by: string | null };

/** A client who received a previous account and still has to pay. */
export type OldAccountHolder = {
  contact_id: number;
  name: string;
  quote_id: number | null;
  trip_file_id: number | null;
  kind: "quote" | "deposit" | "balance";
  amount_cents: number;
  date: string | null;
  told_at: string | null;
};

/** crm/app/Http/Controllers/Api/BankAccountController.php */
export type BankSettings = {
  account: BankAccount | null;
  default_holder: string;
  holders_of_old: OldAccountHolder[];
  /** Payment emails whose edited text no longer shows the account. */
  templates_without: { key: string; name: string }[];
};

/** Why a commission is due, or what it waits for. */
export type CommissionWhy = "settled" | "corrected" | "cancelled" | "moved" | "started" | "unpaid";

/** The commission of one trip. Below zero: paid out, then no longer earned. */
export type CommissionLine = {
  trip_id: number;
  can_open: boolean;
  reference: string;
  client: string;
  destination: string | null;
  amount_cents: number;
  total_cents: number;
  rate_bp: number;
  why: CommissionWhy;
  date: string | null;
};

export type PayoutMethod = Exclude<PaymentMethod, "carte">;
export type Payout = {
  id: number;
  method: PayoutMethod;
  invoice_number: string | null;
  amount_cents: number;
  paid_on: string;
  trips: { client: string; destination: string | null; amount_cents: number }[];
};

/** `paid_cents`: since January. */
export type CommissionTotals = { due_cents: number; upcoming_cents: number; paid_cents: number };
export type Commissions = CommissionTotals & { due: CommissionLine[]; upcoming: CommissionLine[]; payouts: Payout[] };

export type Apporteur = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  /** 1000 is 10 %. */
  commission_rate_bp: number;
  active: boolean;
  access: "none" | "never" | "invited" | "expired" | "used";
  last_login_at: string | null;
};
export type ApporteurRow = Apporteur & CommissionTotals & { due: CommissionLine[]; clients: number; quotes_sent: number; quotes_accepted: number };
export type ApporteurDetail = Apporteur & Commissions & { activity: { clients: number; quotes: number; trips: number; emails: number } };

type Giver = Pick<Apporteur, "id" | "name" | "active" | "commission_rate_bp">;
/** Who brought a client, and the sold trips whose commission can still change hands. */
export type BroughtBy = {
  now: Giver | null;
  choices: Giver[];
  trips: { id: number; destination: string | null; departure_on: string | null; total_cents: number; apporteur_id: number | null; apporteur_name: string | null }[];
};

export type ReportSplit = "destination" | "source" | "apporteur" | "country" | "partner";

/** One line of "D'où viennent les ventes". `trips` and `cents` do not exist for an apporteur. */
export type ReportGroup = { key: string; label: string; requests: number; won: number; trips?: number; cents?: number };

export type OwedLine = { id: number; client: string; destination: string | null; amount_cents: number; due_on: string | null; late: boolean; waits_for: "deposit" | "balance" | "all" };

export type ReportSheet = "ventes" | "paiements" | "commissions" | "demandes";

/** The figures of a period (crm/app/Services/Reports.php). `ReportMoney` does not exist for an apporteur. */
export type Report = {
  from: string;
  to: string;
  month: string | null;
  requests: { total: number; won: number; live: number; lost: number; reasons: { label: string; count: number }[] };
  exports: { key: ReportSheet; name: string; count: number }[];
  groups: Partial<Record<ReportSplit, ReportGroup[]>>;
} & Partial<ReportMoney>;

export type ReportMoney = {
  sold: { cents: number; count: number; pending_cents: number; pending_count: number; year_before_cents: number };
  received: { cents: number; year_before_cents: number };
  owed: { cents: number; late_cents: number; lines: OwedLine[] };
  /** `inside`: false for the months shown only to compare. */
  months: { month: string; sold_cents: number; received_cents: number; inside: boolean }[];
};

export type ReportLines = {
  requests: { id: number; contact_id: number; client: string; destination: string | null; date: string; state: "won" | "live" | "lost"; reason: string | null }[];
  trips?: { id: number; client: string; destination: string | null; date: string; total_cents: number }[];
};

export type SheetData = { key: string; name: string; columns: [string, "text" | "date" | "money" | "number"][]; rows: (string | number | null)[][] };
