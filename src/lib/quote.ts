// The arithmetic of a quote, for the preview that follows the typing. The CRM computes it again when
// saving (crm/app/Models/Quote.php): keep the two in step.
import type { QuoteDetail, QuoteLine, QuoteSchedule, QuoteStatus } from "@/lib/crm-types";

const DEPOSIT_PERCENT = 33;
const BALANCE_DAYS = 40;

export const VAT_RATES = [
  { value: 0, label: "0 % hors UE" },
  { value: 20, label: "20 % UE" },
  { value: 10, label: "10 % transport" },
] as const;

export const QUOTE_STATUS: Record<QuoteStatus, { label: string; tone: "neutral" | "info" | "money" | "problem" }> = {
  brouillon: { label: "Brouillon", tone: "neutral" },
  envoye: { label: "Envoyé", tone: "info" },
  accepte: { label: "Accepté", tone: "money" },
  refuse: { label: "Refusé", tone: "problem" },
  expire: { label: "Expiré", tone: "problem" },
};

/** Today in the agency's time zone, "YYYY-MM-DD". */
export const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

/** Moves a "YYYY-MM-DD" by whole days, away from any clock change. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** "2027-03-14" to "14/03/2027": a calendar day has no time zone to convert. */
export const frDay = (day: string) => day.slice(0, 10).split("-").reverse().join("/");

export const lineTotal = (l: QuoteLine) => l.quantity * l.unit_price_cents;
export const quoteTotal = (lines: QuoteLine[]) => lines.reduce((sum, l) => sum + lineTotal(l), 0);

/** The VAT already inside the prices, highest rate first. */
export function vatIncluded(lines: QuoteLine[]): { rate: number; cents: number }[] {
  return [20, 10]
    .filter((rate) => lines.some((l) => l.vat_rate === rate))
    .map((rate) => ({
      rate,
      cents: lines.filter((l) => l.vat_rate === rate).reduce((sum, l) => sum + Math.round((lineTotal(l) * rate) / (100 + rate)), 0),
    }));
}

export function quoteSchedule(total: number, departure: string | null, issued: string): QuoteSchedule | null {
  if (!departure) return null;
  const due = addDays(departure, -BALANCE_DAYS);
  if (due <= issued) return { deposit_cents: total, balance_cents: 0, balance_due_on: null };
  const deposit = Math.round((total * DEPOSIT_PERCENT) / 100);
  return { deposit_cents: deposit, balance_cents: total - deposit, balance_due_on: due };
}

/** What the printed quote shows. */
export type Paper = Pick<
  QuoteDetail,
  "reference" | "version" | "subject" | "departure_on" | "return_on" | "travelers_count" | "program" | "validity_days" | "issued_on" | "lines" | "client_name" | "client_details" | "has_bank_details"
>;
