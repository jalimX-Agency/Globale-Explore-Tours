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
};

export type ContactList = Paginated<ContactRow> & {
  meta: { counts: { all: number; prospects: number; clients: number; sans_relance: number; a_relancer: number; archives: number } };
};

export type HistoryEntry = { id: number | string; action: string; by: string | null; at: string | null; from: string | null; to: string | null; label?: string | null; note?: string | null };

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
  allowed_next: { value: string; label: string }[];
};

export type ContactDetail = Omit<ContactRow, "stage" | "stage_label" | "destination" | "next_follow_up_at"> & {
  created_at: string | null;
  history: HistoryEntry[];
  whatsapp: string | null;
  nationality: string | null;
  requests: TravelRequest[];
  archived: boolean;
};

export type Dashboard = {
  active_prospects: number;
  clients: number;
  contacts: number;
  tasks_todo: number;
  missing_follow_up: number;
  by_stage: { value: string; label: string; count: number }[];
  upcoming_follow_ups: { id: number; contact_id: number; contact_name: string; stage_label: string; next_follow_up_at: string; overdue: boolean }[];
  revenue_cents?: number; // only present for administrators
  my_commission_cents?: number; // only present for apporteurs
};

export type CrmTask = { id: number; title: string; due_at: string | null; status: string; overdue_days: number };

export const euros = (cents: number) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(cents / 100);

export const frDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("fr-FR") : "—");

/** True when a date is already behind us (used to flag late follow-ups). */
export const isPast = (iso: string) => new Date(iso).getTime() < Date.now();

/** "Aujourd'hui", "Demain", "Dans 4 j", "En retard de 3 j": what a follow-up date means right now. */
export function followUpLabel(iso: string): { text: string; tone: "problem" | "warn" | "neutral" } {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((day(new Date(iso)) - day(new Date())) / 86_400_000);
  if (diff < 0) return { text: `En retard de ${-diff} j`, tone: "problem" };
  if (diff === 0) return { text: "Aujourd'hui", tone: "warn" };
  if (diff === 1) return { text: "Demain", tone: "neutral" };
  return { text: diff <= 14 ? `Dans ${diff} j` : frDate(iso), tone: "neutral" };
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

export type SiteRequest = TravelRequest & {
  contact_id: number;
  contact_name: string;
  contact_email: string | null;
  contact_phone: string | null;
  created_at: string;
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
