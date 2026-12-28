// How commissions are worded. What is due, and when, is decided by the CRM (crm/app/Services/Commissions.php).
import { frDate, type Apporteur, type CommissionLine } from "@/lib/crm-types";
import { frDay } from "@/lib/quote";
import { money } from "@/lib/trip";

/** 1000 to "10 %", 750 to "7,5 %". */
export const rate = (bp: number) => `${(bp / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })}\u00a0%`;

/** The same rounding as the CRM. */
export const commissionOf = (total: number, bp: number) => Math.floor((total * bp + 5000) / 10000);

export function whyText(l: CommissionLine): string {
  const on = l.date ? ` le ${frDay(l.date)}` : "";
  switch (l.why) {
    case "settled": return `Payé en entier${on}`;
    case "corrected": return "Prix corrigé après le versement";
    case "cancelled": return `Annulé${on}, après le versement`;
    case "moved": return "Passé à quelqu'un d'autre après le versement";
    case "started": return l.date ? `Solde attendu${on}` : "Solde attendu";
    case "unpaid": return "Rien de reçu du client";
  }
}

export function accessText(a: Pick<Apporteur, "access" | "active" | "last_login_at">): string {
  if (!a.active) return "Désactivé";
  switch (a.access) {
    case "none": return "Sans accès au CRM";
    case "never": return "Ne s'est jamais connecté au CRM";
    case "invited": return "Invitation envoyée";
    case "expired": return "Invitation expirée";
    case "used": return `Dernière connexion le ${frDate(a.last_login_at)}`;
  }
}

export const sumOf = (lines: { amount_cents: number }[]) => lines.reduce((n, l) => n + l.amount_cents, 0);

/** "10 % de 8 400 €": only for a commission counted from the price. */
export const howText = (l: CommissionLine) => (l.amount_cents > 0 && l.why !== "corrected" ? `${rate(l.rate_bp)} de ${money(l.total_cents)}` : null);
