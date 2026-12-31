import { daysUntil } from "@/lib/crm-types";

export type JournalKind = "clients" | "voyages" | "consultations" | "suppressions" | "acces";
export type JournalLink = { type: "contact" | "quote" | "trip" | "partner" | "apporteur"; id: number };

/** One thing someone did; several records dealt with at once are one line. */
export type JournalLine = {
  ids: number[];
  at: string;
  by: string;
  kind: JournalKind;
  tag: string | null;
  /** Every other piece is what the line is about. */
  text: string[];
  link: JournalLink | null;
  changes: [string, string, string][];
  items: { label: string; link: JournalLink | null }[];
  note: string | null;
  ip: string | null;
  /** An erased client can still be taken back from a backup until then. */
  recover_until: string | null;
};
export type JournalPage = { data: JournalLine[]; meta: { page: number; last_page: number; total: number; people: { id: number; name: string }[] } };
export type JournalFilters = { q?: string; person?: string; kind?: JournalKind; days: number };

export const KINDS: { value: JournalKind; label: string }[] = [
  { value: "clients", label: "Clients" },
  { value: "voyages", label: "Voyages et argent" },
  { value: "consultations", label: "Ouvert ou exporté" },
  { value: "suppressions", label: "Suppressions" },
  { value: "acces", label: "Accès et réglages" },
];

export const PERIODS = [
  { value: 1, label: "Aujourd'hui" },
  { value: 7, label: "7 derniers jours" },
  { value: 30, label: "30 derniers jours" },
  { value: 365, label: "12 mois" },
];
export const DAYS = 30;

const PAGE = { contact: "prospects", quote: "devis", trip: "dossiers", partner: "agences", apporteur: "apporteurs" };
export const linkHref = (l: JournalLink) => `/admin/crm/${PAGE[l.type]}/${l.id}`;
export const LINK_LABEL: Record<JournalLink["type"], string> = { contact: "Ouvrir la fiche", quote: "Ouvrir le devis", trip: "Ouvrir le dossier", partner: "Ouvrir l'agence", apporteur: "Ouvrir l'apporteur" };

const ZONE = "Europe/Paris";
export const dayKey = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: ZONE });

export function dayTitle(iso: string): string {
  const ago = -daysUntil(iso);
  if (ago === 0) return "Aujourd'hui";
  if (ago === 1) return "Hier";
  const far = dayKey(iso).slice(0, 4) !== dayKey(new Date().toISOString()).slice(0, 4);
  const text = new Date(iso).toLocaleDateString("fr-FR", { timeZone: ZONE, weekday: "long", day: "numeric", month: "long", ...(far ? { year: "numeric" } : {}) });
  return text[0].toUpperCase() + text.slice(1);
}

export function journalHref(f: Partial<JournalFilters> & { page?: number }): string {
  const s = new URLSearchParams();
  if (f.kind) s.set("type", f.kind);
  if (f.person) s.set("personne", f.person);
  if (f.days && f.days !== DAYS) s.set("jours", String(f.days));
  if (f.q) s.set("q", f.q);
  if (f.page && f.page > 1) s.set("page", String(f.page));
  return `/admin/reglages/journal${s.size ? `?${s}` : ""}`;
}
