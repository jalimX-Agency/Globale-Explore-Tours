// What a person can ask about their data, and the records kept long enough (crm/app/Services/PersonalData.php).
import { money } from "@/lib/trip";

export type Blocking = { code: "ahead" | "undated" | "owed" | "refund"; name: string; date: string | null; starts: string | null; amount_cents: number };

/** What can be done with this person's data today. */
export type Situation = {
  blocking: Blocking[];
  remind_on: string | null;
  /** Trips that stay, without the name. */
  kept_trips: number;
  kept_cents: number;
  documents: number;
  passport: boolean;
  /** Supplier invoices and proofs of payment that would go too. */
  papers: number;
};

export type Durations = { prospect: number; client: number };
export type DueRow = { id: number; name: string; reach: string | null; client: boolean; years: number; since: string };
export type HandledRow = { id: number; what: "exported" | "offers_refused" | "erased" | "anonymized" | "kept"; why: string | null; until: string | null; contact_id: number | null; name: string | null; at: string; by: string | null };
export type RetentionPage = {
  data: DueRow[];
  meta: { page: number; last_page: number; total: number };
  handled: { total: number; data: HandledRow[] };
  durations: Durations;
  choices: Record<keyof Durations, number[]>;
  reasons: string[];
};

export const RETENTION = "/admin/reglages/donnees-personnelles";

/** "26 février 2027", for a day or an instant. */
export const fullDay = (iso: string, month: "long" | "short" = "long") =>
  new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("fr-FR", { day: "numeric", month, year: "numeric", timeZone: "Europe/Paris" });

/** One reason not to erase today, after the name of the trip. */
export function blockedBy(b: Blocking, today: string): string {
  const owed = b.amount_cents > 0 ? ` et ${money(b.amount_cents)} restent à payer` : "";
  switch (b.code) {
    case "ahead": return (b.starts && b.starts > today ? ` part le ${fullDay(b.starts)}` : ` rentre le ${fullDay(b.date!)}`) + owed;
    case "undated": return ` est vendu, sans date de départ${owed}`;
    case "owed": return ` : ${money(b.amount_cents)} restent à payer`;
    case "refund": return ` est annulé : ${money(b.amount_cents)} restent à rembourser`;
  }
}

/** The answer to send by hand, once it is done. */
export const erasedReply = (at: string, invoices: boolean) =>
  `Bonjour,\n\nVos données personnelles ont été effacées de notre logiciel le ${fullDay(at)}. Elles disparaîtront de nos copies de sauvegarde sous 30 jours.` +
  (invoices ? "\n\nNous conservons vos factures, comme la loi nous y oblige." : "") +
  "\n\nGlobale Explore Tours";

export type Company = { key: string; name: string; role: string; data: string; country: string | null; agreed_on: string | null };
/** The record of processing the law asks for (crm/app/Services/Register.php). */
export type RegisterPage = { companies: Company[]; kept: { name: string; why: string; data: string; basis: string; time: string }[] };

export const REGISTER = `${RETENTION}/registre`;
