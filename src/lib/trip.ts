// How a trip file is worded. What there is to do, and its state, are decided by the CRM
// (crm/app/Models/TripFile.php): nothing here computes them again.
import { daysUntil, frDate, type Departure, type PaymentMethod, type RecordTrip, type TripMissing, type TripPayment, type TripStatus, type TripSummary } from "@/lib/crm-types";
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

export const methodLabel = (m: TripPayment["method"]) => METHODS.find((x) => x.value === m)?.label ?? "Moyen non précisé";

/** "990 €", and the cents only when there are some. */
export const money = (cents: number) =>
  (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });

/** "1 voyageur", "3 voyageurs". */
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("fr-FR")}\u00a0${n > 1 ? many : one}`;

/** Whole days from today to a calendar day; negative when it is behind us. */
export const daysTo = (day: string) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86_400_000);

export const tripDates = (t: Pick<TripSummary, "departure_on" | "return_on">) =>
  !t.departure_on ? "Dates à préciser" : t.return_on ? `${frDay(t.departure_on)} au ${frDay(t.return_on)}` : `Départ le ${frDay(t.departure_on)}`;

export type TodoAction = "pay" | "fill" | "passport" | "refund" | "add_documents" | "send_documents";

function departure(t: TripSummary) {
  const days = daysTo(t.departure_on!);
  return days === 0 ? "Départ aujourd'hui." : `Départ dans ${count(days, "jour")}.`;
}

/** The next step in words, and the button that does it. */
export function todoText(t: TripSummary): { title: string; detail: string; action?: { key: TodoAction; label: string } } {
  const d = t.todo;
  const amount = money(d.amount_cents ?? 0);
  const pay = t.can_pay ? ({ key: "pay", label: "Noter un paiement" } as const) : undefined;
  const toRenew = d.expiring ? `Et ${count(d.expiring, "passeport")} à renouveler.` : "";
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
    case "payment_unknown":
      return d.tone === "quiet"
        ? { title: "Paiement inconnu", detail: "Voyage terminé. Le fichier importé ne dit pas ce qui a été payé.", action: pay }
        : { title: "Paiement à vérifier", detail: "Le fichier importé ne dit pas ce que le client a déjà payé.", action: pay };
    case "past":
      return { title: "Date passée, aucun paiement", detail: `${t.can_pay ? "Notez le paiement reçu" : "Si le client a payé, prévenez l'agence"}, ou annulez le voyage s'il n'a pas eu lieu.`, action: pay };
    case "deposit":
      return {
        title: d.all_now ? `Règlement attendu : ${amount}` : t.paid_cents > 0 ? `Il manque ${amount} sur l'acompte` : `Acompte attendu : ${amount}`,
        detail: toComplete || "Les voyageurs sont complets.",
        action: pay,
      };
    case "balance_late":
      return {
        title: `Solde en retard : ${amount}`,
        detail: [`Attendu le ${frDay(d.date!)}, il y a ${count(-daysTo(d.date!), "jour")}.`, toComplete, toRenew].filter(Boolean).join(" "),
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
    case "documents_missing":
      return { title: "Ajouter les billets et les vouchers", detail: [departure(t), "Tout est payé.", toRenew].filter(Boolean).join(" "), action: { key: "add_documents", label: "Ajouter des documents" } };
    case "documents": {
      const n = d.count ?? 1;
      return {
        title: !d.some_sent ? "Envoyer les documents de voyage" : n > 1 ? "Envoyer les nouveaux documents" : "Envoyer le nouveau document",
        detail: [departure(t), n > 1 ? `${n} documents prêts, pas encore envoyés.` : "1 document prêt, pas encore envoyé.", toRenew].filter(Boolean).join(" "),
        action: { key: "send_documents", label: "Envoyer au client" },
      };
    }
    case "ready": {
      const days = t.departure_on ? daysTo(t.departure_on) : 0;
      return days >= 0
        ? { title: "Prêt à partir", detail: days === 0 ? "Départ aujourd'hui." : `Départ dans ${count(days, "jour")}.` }
        : { title: "Voyage en cours", detail: t.return_on ? `Retour le ${frDay(t.return_on)}.` : "Date de retour à préciser." };
    }
  }
}

/** One thing missing before a departure, in a few words. */
export function missingText(m: TripMissing): string {
  const amount = money(m.amount_cents ?? 0);
  const many = (m.count ?? 1) > 1;
  switch (m.code) {
    case "dates": return m.date ? "Date de retour à fixer" : "Dates à fixer";
    case "payment": return `${amount} à régler`;
    case "payment_unknown": return "Paiement à vérifier";
    case "deposit": return `Acompte de ${amount} attendu`;
    case "balance_late": return `Solde de ${amount} en retard`;
    case "balance": return `Solde de ${amount}${m.date ? ` avant le ${frDay(m.date).slice(0, 5)}` : ""}`;
    case "travelers": return `${count(m.count ?? 1, "voyageur")} à compléter`;
    case "passport_expired": return many ? `${m.count} passeports expirent avant le retour` : `Le passeport${m.name ? ` de ${m.name}` : ""} expire avant le retour`;
    case "passport": return many ? `${m.count} passeports à renouveler` : `Passeport${m.name ? ` de ${m.name}` : ""} à renouveler`;
    case "documents_missing": return "Aucun document";
    case "documents": return `${count(m.count ?? 1, "document")} à envoyer`;
  }
}

/** "dans 5 j", "demain" ; for those away, when they come back. */
export function whenText(d: Departure): string {
  const day = d.group === "away" ? d.return_on : d.departure_on;
  if (!day) return "";
  const n = daysTo(day);
  return `${d.group === "away" ? "rentre " : ""}${n === 0 ? "aujourd'hui" : n === 1 ? "demain" : `dans ${n} j`}`;
}

export const travelerName = (p: { first_name: string | null; last_name: string | null }) => [p.first_name, p.last_name].filter(Boolean).join(" ");

/** What to write to the client at this step, and whether they were already asked and are left time to answer. */
export function stepMessage(t: RecordTrip): { template: string; label: string; title?: string; detail?: string; waiting: boolean } | null {
  if (!t.can_write) return null;
  if (t.to_thank) {
    return {
      template: "merci",
      label: "Écrire au client",
      title: "Remercier le client",
      detail: `Rentré il y a ${count(-daysTo(t.return_on!), "jour")}. C'est le bon moment pour demander un avis.`,
      waiting: false,
    };
  }
  const { code, all_now } = t.todo;
  if (!["deposit", "balance_late", "unpaid"].includes(code)) return null;
  const template = code === "deposit" && !all_now ? "acompte" : "solde";
  const last = t.last_message;
  const waiting = !!last && [template, "libre"].includes(last.template) && (t.remind_on ? daysTo(t.remind_on) > 0 : daysUntil(last.at) > -3);
  const asked = last && [template, "libre"].includes(last.template);
  return {
    template,
    label: asked ? "Écrire à nouveau" : code === "deposit" ? (all_now ? "Demander le règlement" : "Demander l'acompte") : "Relancer le client",
    detail: waiting ? `Écrit ${daysUntil(last.at) === 0 ? "aujourd'hui" : `le ${frDate(last.at)}`}.${t.remind_on ? ` Rappel prévu le ${frDay(t.remind_on)}.` : ""}` : undefined,
    waiting,
  };
}
