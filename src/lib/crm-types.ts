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
  next_follow_up_at: string | null;
};

export type TravelRequest = {
  id: number;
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

export type ContactDetail = Omit<ContactRow, "stage" | "next_follow_up_at"> & {
  whatsapp: string | null;
  nationality: string | null;
  requests: TravelRequest[];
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
