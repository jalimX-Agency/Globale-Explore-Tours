// How a trip file is worded. What there is to do, and its state, are decided by the CRM
// (crm/app/Models/TripFile.php): nothing here computes them again.
import type { PaymentMethod, TripDetail, TripStatus, TripSummary } from "@/lib/crm-types";
import { frDay, today } from "@/lib/quote";

export const TRIP_STATUS: Record<TripStatus, { label: string; tone: "neutral" | "info" | "money" | "warn" | "problem" }> = {
  en_attente: { label: "En attente", tone: "warn" },
  confirme: { label: "Confirmé", tone: "info" },
  solde: { label: "Soldé", tone: "money" },
  termine: { label: "Terminé", tone: "neutral" },
  annule: { label: "Annulé", tone: "problem" },
};

export const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "virement", label: "Virement" },
  { value: "carte", label: "Carte bancaire" },
  { value: "especes", label: "Espèces" },
  { value: "cheque", label: "Chèque" },
];

/** "990 €", and the cents only when there are some. */
export const money = (cents: number) =>
  (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });

/** "1 voyageur", "3 voyageurs". */
export const count = (n: number, one: string, many = `${one}s`) => `${n}\u00a0${n > 1 ? many : one}`;

/** Whole days from today to a calendar day; negative when it is behind us. */
export const daysTo = (day: string) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86_400_000);

export const tripDates = (t: Pick<TripSummary, "departure_on" | "return_on">) =>
  t.departure_on && t.return_on ? `${frDay(t.departure_on)} au ${frDay(t.return_on)}` : "Dates à préciser";

export type TodoAction = "pay" | "fill" | "passport" | "refund";

/** The next step in words, and the button that does it. */
export function todoText(t: TripSummary): { title: string; detail: string; action?: { key: TodoAction; label: string } } {
  const d = t.todo;
  const amount = money(d.amount_cents ?? 0);
  const pay = { key: "pay", label: "Noter un paiement" } as const;
  const toComplete = d.missing ? `Et ${count(d.missing, "voyageur")} à compléter.` : "";
  switch (d.code) {
    case "refund":
      return { title: `Rembourser ${amount}`, detail: "Le client attend son remboursement.", action: { key: "refund", label: "Remboursement fait" } };
    case "cancelled":
      return { title: "Rien à faire", detail: d.amount_cents ? `${amount} remboursés.` : "Aucun montant à rembourser." };
    case "unpaid":
      return { title: `Solde impayé : ${amount}`, detail: "Le voyage est terminé.", action: pay };
    case "finished":
      return { title: "Rien à faire", detail: "Voyage terminé et réglé." };
    case "past":
      return { title: "Date passée, aucun paiement", detail: "Notez le paiement reçu, ou annulez le voyage s'il n'a pas eu lieu.", action: pay };
    case "deposit":
      return {
        title: d.all_now ? `Règlement attendu : ${amount}` : t.paid_cents > 0 ? `Il manque ${amount} sur l'acompte` : `Acompte attendu : ${amount}`,
        detail: toComplete || "Les voyageurs sont complets.",
        action: pay,
      };
    case "balance_late":
      return {
        title: `Solde en retard : ${amount}`,
        detail: [`Attendu le ${frDay(d.date!)}, il y a ${count(-daysTo(d.date!), "jour")}.`, toComplete, d.expiring ? `Et ${count(d.expiring, "passeport")} à renouveler.` : ""].filter(Boolean).join(" "),
        action: pay,
      };
    case "travelers":
      return {
        title: `${count(d.missing, "voyageur")} à compléter`,
        detail: t.status === "en_attente" ? "Le paiement demandé est reçu. Le dossier sera confirmé dès que les noms et dates de naissance sont là." : "",
        action: { key: "fill", label: "Compléter" },
      };
    case "passport":
      return {
        title: `Passeport à renouveler : ${d.name || "un voyageur"}`,
        detail: `Il expire le ${frDay(d.date!)}, moins de 6 mois après le retour.${d.expiring > 1 ? ` Et ${count(d.expiring - 1, "autre")}.` : ""}`,
        action: { key: "passport", label: "Voir le voyageur" },
      };
    case "balance":
      return { title: `Solde de ${amount}${d.date ? ` avant le ${frDay(d.date)}` : ""}`, detail: "Rien à faire pour le moment.", action: pay };
    case "ready": {
      const days = t.departure_on ? daysTo(t.departure_on) : 0;
      return days >= 0
        ? { title: "Prêt à partir", detail: days === 0 ? "Départ aujourd'hui." : `Départ dans ${count(days, "jour")}.` }
        : { title: "Voyage en cours", detail: `Retour le ${frDay(t.return_on!)}.` };
    }
  }
}

/** The message asking the client for exactly what is missing, traveler by traveler. */
export function askMessage(t: TripDetail, signature: string): string {
  const lines = t.travelers.flatMap((p, i) => {
    const needs = [
      (!p.first_name || !p.last_name) && "nom et prénom comme sur le passeport",
      !p.birth_date && "date de naissance",
      !p.passport_expires_on ? "date d'expiration du passeport" : p.passport_short && `un passeport renouvelé (l'actuel expire le ${frDay(p.passport_expires_on)})`,
    ].filter(Boolean);
    return needs.length ? [`- ${travelerName(p) || `Voyageur ${i + 1}`} : ${needs.join(", ")}`] : [];
  });
  return `Bonjour ${t.contact.first_name || t.contact.name},\n\nPour préparer votre voyage${t.destination ? ` (${t.destination})` : ""}, il nous manque :\n${lines.join("\n")}\n\nMerci,\n${signature}`;
}

export const travelerName = (p: { first_name: string | null; last_name: string | null }) => [p.first_name, p.last_name].filter(Boolean).join(" ");
