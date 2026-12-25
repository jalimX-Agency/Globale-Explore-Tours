// What there is to do for a client, and in which order. One rule for the card at the top of the record,
// the trips below it and the button within reach of the thumb: they can never disagree.
import { daysUntil, frDate, type ContactDetail, type QuoteSummary, type RecordTrip, type TravelRequest } from "@/lib/crm-types";
import { count, money, stepMessage, todoText } from "@/lib/trip";
import { frDay } from "@/lib/quote";
import type { About } from "@/app/admin/(crm)/crm/messages-actions";

export type Act =
  | { do: "call"; request?: number }
  | { do: "write"; about?: About; template?: string }
  | { do: "open"; href: string }
  | { do: "quote"; request: number }
  | { do: "version"; quote: QuoteSummary }
  | { do: "accept"; quote: QuoteSummary }
  | { do: "note"; request?: number };

export type Action = { label: string; act: Act };

export type Step = {
  /** Lower comes first; from LATER on, nothing is due today. */
  rank: number;
  late?: boolean;
  title: string;
  detail: string;
  main?: Action;
  other?: Action;
};

export const LATER = 50;

/** One trip of the client: asked for, quoted or sold. */
export type Voyage = { key: string; name: string; request?: TravelRequest; trip?: RecordTrip; step: Step | null };

const ZONE = "Europe/Paris";

/** "samedi 26 décembre" */
export const longDay = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: ZONE });

/** "8 au 15 mai 2027", "25 mars au 2 avril 2027", "mai 2027" is never guessed. */
export function dayRange(from: string | null, to: string | null): string {
  if (!from) return "";
  const show = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day.slice(0, 10)}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", ...options });
  const full = { day: "numeric", month: "long", year: "numeric" } as const;
  if (!to || to.slice(0, 10) === from.slice(0, 10)) return show(from, full);
  const start = from.slice(0, 7) === to.slice(0, 7) ? { day: "numeric" } as const
    : from.slice(0, 4) === to.slice(0, 4) ? { day: "numeric", month: "long" } as const : full;
  return `${show(from, start)} au ${show(to, full)}`;
}

export const nameOf = (r: { destination: string | null }) => r.destination ?? "Destination à préciser";

export const isOpen = (r: TravelRequest) => r.stage !== "gagne" && r.stage !== "perdu";

const since = (iso: string) => Math.max(0, -daysUntil(iso));

function requestStep(r: TravelRequest, reach: (request: number) => Action): Step {
  const name = nameOf(r);
  const [q] = r.quotes ?? [];
  const contact = reach(r.id);
  const days = r.next_follow_up_at ? daysUntil(r.next_follow_up_at) : null;
  const due = days === null || days <= 0;
  const quoteAction: Action = !q ? { label: "Préparer un devis", act: { do: "quote", request: r.id } }
    : q.status === "brouillon" ? { label: "Continuer le devis", act: { do: "open", href: `/admin/crm/devis/${q.id}` } }
      : { label: "Nouvelle version", act: { do: "version", quote: q } };

  if (q?.status === "expire" && due) {
    return {
      rank: 1, late: true, title: "Devis expiré sans réponse", detail: `${name}, ${money(q.total_cents)}. Expiré depuis le ${frDate(q.valid_until)}.`,
      main: { label: "Nouvelle version", act: { do: "version", quote: q } }, other: contact,
    };
  }
  if (q?.status === "envoye") {
    const last = r.last_message && q.sent_at && Date.parse(r.last_message.at) >= Date.parse(q.sent_at) ? r.last_message.at : null;
    const lastDay = daysUntil(q.valid_until) === 0 && !(last && daysUntil(last) === 0);
    if (due || lastDay) {
      const waited = since(last ?? q.sent_at ?? new Date().toISOString());
      return {
        rank: 2,
        title: lastDay ? "Devis valable jusqu'à aujourd'hui" : waited ? `${last ? "Sans réponse à votre relance" : "Devis sans réponse"} depuis ${count(waited, "jour")}` : "Devis à relancer",
        detail: `${name}, ${money(q.total_cents)}.${lastDay ? "" : ` Valable jusqu'au ${frDate(q.valid_until)}.`}`,
        main: { label: "Relancer le client", act: { do: "write", about: { quote_id: q.id }, template: "relance" } },
        other: { label: "Le client accepte", act: { do: "accept", quote: q } },
      };
    }
  }
  if (r.stage === "nouveau" && r.source === "site") {
    const at = r.created_at;
    const received = !at ? "" : ` Reçue ${daysUntil(at) === 0 ? "aujourd'hui" : `il y a ${count(since(at), "jour")}`}.`;
    return { rank: 3, late: !!at && daysUntil(at) < -1, title: "Répondre à la demande du site", detail: `${name}.${received}`, main: contact, other: quoteAction };
  }
  const draft = q?.status === "brouillon";
  if (due && !(draft && days === null)) {
    return {
      rank: 4 + 1 / (1 + (days === null ? 0 : -days)), // the one that has waited longest first
      late: days !== null && days < 0,
      title: days === null ? "Rappel à planifier" : days === 0 ? "À rappeler aujourd'hui" : `À rappeler depuis ${count(-days, "jour")}`,
      detail: name, main: contact, other: quoteAction,
    };
  }
  if (draft) {
    return { rank: 6, title: "Devis à terminer", detail: `${name}. ${q.total_cents ? money(q.total_cents) : "Prix à saisir"}, pas encore envoyé.`, main: quoteAction, other: contact };
  }
  return { rank: LATER + days!, title: `Rappeler ${longDay(r.next_follow_up_at!)}`, detail: name, main: { label: "Noter un échange", act: { do: "note", request: r.id } } };
}

const isOver = (t: RecordTrip) => ["finished", "cancelled"].includes(t.todo.code) && !t.to_thank;

function tripStep(t: RecordTrip): Step {
  const s = todoText(t);
  const m = stepMessage(t);
  const file = `/admin/crm/dossiers/${t.id}`;
  const open: Action = { label: "Ouvrir le dossier", act: { do: "open", href: file } };
  const pay: Action | undefined = s.action?.key === "pay" ? { label: "Noter un paiement", act: { do: "open", href: `${file}?paiement=1` } } : undefined;
  const base = { title: m?.title ?? s.title, detail: [`${t.destination ?? "Voyage"}.`, m?.detail ?? s.detail].filter(Boolean).join(" ") };
  if (m?.waiting) return { ...base, rank: LATER + (t.remind_on ? Math.max(0, daysUntil(t.remind_on)) : 1), main: pay ?? open };
  if (m) {
    return {
      ...base, rank: t.to_thank ? 9 : t.todo.tone === "late" ? 0 : 7, late: t.todo.tone === "late",
      main: { label: m.label, act: { do: "write", about: { trip_file_id: t.id }, template: m.template } }, other: pay,
    };
  }
  const quiet = t.todo.code === "balance" || t.todo.code === "ready";
  return { ...base, rank: quiet ? 1000 : t.todo.tone === "late" ? 0 : t.todo.code === "refund" ? 1 : 8, late: t.todo.tone === "late", main: pay && !quiet ? pay : open };
}

/** The client's trips: those under way with the most urgent first, then those that are over. */
export function voyagesOf(c: ContactDetail): { active: Voyage[]; past: Voyage[] } {
  const reach = (request: number): Action =>
    c.phone ? { label: "Appeler", act: { do: "call", request } }
      : c.email ? { label: "Écrire", act: { do: "write", about: { request_id: request }, template: "libre" } }
        : { label: "Noter un échange", act: { do: "note", request } };
  const files = c.trip_files ?? [];
  const active: Voyage[] = [];
  const past: Voyage[] = [];
  for (const r of c.requests) {
    const trip = files.find((t) => t.travel_request_id === r.id);
    const v = { key: `r${r.id}`, name: nameOf(r), request: r, trip };
    if (isOpen(r)) active.push({ ...v, step: requestStep(r, reach) });
    else if (trip && !isOver(trip)) active.push({ ...v, step: tripStep(trip) });
    else past.push({ ...v, step: null });
  }
  // Sold without a request here, or whose request is gone: they stand on their own.
  for (const t of files.filter((f) => !c.requests.some((r) => r.id === f.travel_request_id))) {
    const v = { key: `t${t.id}`, name: t.destination ?? "Voyage", trip: t };
    if (isOver(t)) past.push({ ...v, step: null });
    else active.push({ ...v, step: tripStep(t) });
  }
  return { active: active.sort((a, b) => (a.step?.rank ?? 0) - (b.step?.rank ?? 0)), past };
}

export const tripRange = (t: RecordTrip) => dayRange(t.departure_on, t.return_on);

/** Where a quote stands, in one line. */
export function quoteLine(q: QuoteSummary): string {
  const on = (iso: string | null) => (!iso ? "" : daysUntil(iso) === 0 ? "aujourd'hui" : `le ${frDate(iso)}`);
  switch (q.status) {
    case "brouillon": return "Pas encore envoyé";
    case "envoye": return `Envoyé ${on(q.sent_at)}, valable jusqu'au ${frDay(q.valid_until)}`;
    case "accepte": return `Accepté ${on(q.closed_at)}`;
    case "refuse": return `Refusé ${on(q.closed_at)}${q.refusal_reason ? ` : ${q.refusal_reason}` : ""}`;
    case "expire": return `Expiré depuis le ${frDay(q.valid_until)}`;
  }
}
