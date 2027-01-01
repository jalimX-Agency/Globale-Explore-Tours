// From the cells of a file to clients and trips: what each line says, what stops it, and who it belongs to.
import { fold, has, withTrips, type Answers, type Column, type Field, type Table } from "./columns";
import type { Cell } from "./read";

/** What the CRM knows about a line's client. */
export type Person = { id: number; name: string; hint: string | null; already: boolean };
export type Match = { contact: Person | null; namesakes: Person[] };
export const NOBODY: Match = { contact: null, namesakes: [] };

/** A line as it stands: its cells, and what the person corrected, left out or answered. */
export type Row = {
  id: number;
  line: number;
  cells: Cell[];
  fixed: Partial<Record<Field, string>>;
  out: boolean;
  /** Left out by itself, and why. */
  why?: "already" | "twice" | "total";
  match: Match;
  /** The answer to "is it the same person?": their number, or someone else. */
  same?: number | "other";
};

export type Issue = { field: Field; label: string; text: string; /** The line can do without it. */ without?: string };

export type Line = {
  civility: string | null; first: string | null; last: string | null; name: string;
  email: string | null; phone: string | null; address: string | null; country: string | null; notes: string | null;
  trip: string | null; departure: string | null; return: string | null; sold: string | null;
  travelers: number | null; total: number | null; paid: number | null;
  issue: Issue | null;
};

export type State = "bad" | "ask" | "ok" | "out";

const MONTHS = ["jan", "fe|fev", "mar", "a[pv]r", "ma[iy]", "juin|jun", "juil|jul", "aou|aug", "sep", "oct", "nov", "dec"].map((m) => new RegExp(`^(${m})`));

export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });

/** "2025-04-12", or null when the text is not a day. */
export function readDay(cell: Cell, order: "fr" | "us"): string | null {
  if (cell.day) return cell.day;
  const t = cell.text.replace(/\s+\d{1,2}[:h]\d{2}.*$/, "").trim();
  let y = 0, m = 0, d = 0;
  let x: RegExpExecArray | null;
  if ((x = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(T.*)?$/.exec(t))) [y, m, d] = [+x[1], +x[2], +x[3]];
  else if ((x = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4}|\d{2})$/.exec(t))) {
    [d, m, y] = order === "us" ? [+x[2], +x[1], +x[3]] : [+x[1], +x[2], +x[3]];
  } else {
    const words = fold(t).split(" ");
    const at = words.findIndex((w) => MONTHS.some((r) => r.test(w)));
    const numbers = words.map((w) => parseInt(w, 10)).filter((n) => !isNaN(n));
    if (at < 0 || numbers.length !== 2) return null;
    m = MONTHS.findIndex((r) => r.test(words[at])) + 1;
    [d, y] = numbers;
  }
  if (y < 100) y += 2000;
  const day = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const real = new Date(`${day}T00:00:00Z`);
  return y >= 1990 && y <= 2100 && !isNaN(real.getTime()) && real.toISOString().startsWith(day) ? day : null;
}

/** Cents, or null when it is not an amount in euros. "3 900,00 €", "3.900", "3,900.50" and "1290" all are. */
export function readMoney(cell: Cell): number | null {
  let t = cell.number !== undefined ? String(cell.number) : cell.text.replace(/€|eur(os?)?|ttc/gi, "").replace(/[\s'’]/g, "");
  if (cell.number === undefined) {
    if (!/^\d[\d.,]*$/.test(t)) return null;
    // One or two digits after the last mark are cents; three are thousands.
    const cents = /[.,](\d{1,2})$/.exec(t);
    t = (cents ? t.slice(0, -cents[0].length) : t).replace(/[.,]/g, "") + (cents ? `.${cents[1]}` : "");
  }
  const n = Math.round(Number(t) * 100);
  return n >= 0 && n <= 1_000_000_000 ? n : null;
}

/** "2", "2 adultes + 1 enfant". */
function readCount(cell: Cell): number | null {
  const n = (cell.text.match(/\d+/g) ?? []).reduce((s, x) => s + Number(x), 0);
  return n >= 1 && n <= 200 ? n : null;
}

const readEmail = (t: string) => t.split(/[;,\s]+/).filter(Boolean).find((e) => /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/i.test(e) && !/\.\.|^\.|\.@/.test(e)) ?? null;

/** Excel drops the first zero of "06 11…" when it takes it for a number. */
function readPhone(cell: Cell): string | null {
  const digits = cell.text.replace(/\D/g, "");
  if (cell.number !== undefined || /^\d+$/.test(cell.text)) {
    if (/^[1-9]\d{8}$/.test(digits)) return `0${digits}`;
    if (/^33[1-9]\d{8}$/.test(digits)) return `+${digits}`;
  }
  return digits.length >= 6 && digits.length <= 15 * 2 ? cell.text.slice(0, 40) : null;
}

const soft = (s: string) => (s === s.toUpperCase() && /\p{Lu}{2}/u.test(s) ? s.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : s);

/** "M. Julien MARTIN", "MARTIN Julien" and "Famille Petit" : which part is the first name. */
export function splitName(full: string): { civility: string | null; first: string | null; last: string | null } {
  let words = full.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  const title = /^(mr|m|monsieur|mme|madame|mlle|mademoiselle)\.?$/i.exec(words[0] ?? "");
  let civility: string | null = null;
  if (title && words.length > 1) {
    civility = /^m(r|onsieur)?$/i.test(title[1]) ? "M." : "Mme";
    words = words.slice(1);
  }
  if (words.length < 2 || /^(famille|fam|groupe|association|asso|societe|sarl|sas|mr|m|mme)\.?$/i.test(fold(words[0])) || /[&/+]| et /.test(full)) return { civility, first: null, last: soft(words.join(" ")) || null };
  const capitals = words.filter((w) => w === w.toUpperCase() && /\p{Lu}{2}/u.test(w));
  const last = capitals.length && capitals.length < words.length ? capitals : words.slice(1);
  return { civility, first: soft(words.filter((w) => !last.includes(w)).join(" ")) || null, last: soft(last.join(" ")) };
}

export const WITHOUT: Partial<Record<Field, string>> = {
  email: "Sans email", phone: "Sans téléphone", return: "Sans date de retour", sold: "Sans date de vente", travelers: "1 voyageur", total: "Prix inconnu", paid: "Paiement inconnu",
};

const quote = (t: string) => `« ${t.length > 40 ? `${t.slice(0, 40)}…` : t} »`;

/** Everything a line says, and the first thing that stops it. */
export function readLine(row: Row, columns: Column[], order: "fr" | "us", answers: Answers): Line {
  const cell = (f: Field): Cell => {
    const fixed = row.fixed[f];
    if (fixed !== undefined) return { text: fixed };
    const c = columns.find((c) => c.field === f);
    return (c && row.cells[c.at]) || { text: "" };
  };
  const text = (f: Field) => cell(f).text || null;
  let issue: Issue | null = null;
  const stop = (i: Issue) => { issue ??= i; };
  /** Read when written; a value that cannot be read is never dropped in silence. */
  const read = <T,>(f: Field, label: string, how: (c: Cell) => T | null, wrong: string): T | null => {
    // A corrected date is typed the French way, whatever the file does.
    const c = cell(f);
    if (!c.text) return null;
    const v = how(c);
    if (v === null) stop({ field: f, label, text: `${quote(c.text)} ${wrong}`, without: WITHOUT[f] });
    return v;
  };

  const whole = row.fixed.name ?? (has(columns, "name") ? cell("name").text : null);
  const parts = whole !== null ? splitName(whole) : has(columns, "first") ? { civility: null, first: soft(cell("first").text) || null, last: soft(cell("last").text) || null } : splitName(cell("last").text);
  // A first name alone is still a name to call someone by.
  const named = parts.last ? parts : { ...parts, first: null, last: parts.first };
  if (!named.last) stop({ field: "name", label: "Nom du client", text: "Le nom du client manque." });
  const email = read("email", "Email", (c) => readEmail(c.text), "n'est pas un email.");
  const phone = read("phone", "Téléphone", readPhone, "n'est pas un téléphone.");

  const line: Omit<Line, "issue"> = {
    ...named, name: [named.civility, named.first, named.last].filter(Boolean).join(" "), email, phone,
    address: text("address"), country: text("country"),
    notes: columns.filter((c) => c.field === "notes" && row.cells[c.at]?.text).map((c) => `${c.title} : ${row.cells[c.at].text}`).join("\n").slice(0, 2000) || null,
    trip: null, departure: null, return: null, sold: null, travelers: null, total: null, paid: null,
  };
  if (withTrips(columns)) {
    const day = (f: Field) => (c: Cell) => readDay(c, row.fixed[f] !== undefined ? "fr" : order);
    line.trip = text("trip");
    line.departure = read("departure", "Date de départ", day("departure"), "n'est pas une date.");
    if (!line.departure) stop({ field: "departure", label: "Date de départ", text: "La date de départ manque." });
    line.return = read("return", "Date de retour", day("return"), "n'est pas une date.");
    if (line.departure && line.return && line.return < line.departure) stop({ field: "return", label: "Date de retour", text: "Le retour est avant le départ.", without: WITHOUT.return });
    line.sold = read("sold", "Date de vente", day("sold"), "n'est pas une date.");
    if (line.sold && line.sold > today()) stop({ field: "sold", label: "Date de vente", text: "La date de vente est dans le futur.", without: WITHOUT.sold });
    line.travelers = read("travelers", "Nombre de voyageurs", readCount, "n'est pas un nombre de voyageurs.");
    line.total = read("total", "Prix total en euros", readMoney, "n'est pas un montant en euros.");
    line.paid = has(columns, "paid") ? read("paid", "Montant payé en euros", readMoney, "n'est pas un montant en euros.") : answers.paid === "unknown" ? null : line.total;
    // Nothing paid on a trip already made: old files often leave the 0 there. The CRM reads it the same way.
    if (line.paid === 0 && line.departure && line.departure < today()) line.paid = null;
    if (line.total !== null && line.paid !== null && line.paid > line.total) stop({ field: "paid", label: "Montant payé en euros", text: "Le montant payé dépasse le prix.", without: WITHOUT.paid });
    line.total ??= line.paid;
  }
  return { ...line, issue };
}

export const isTotal = (line: Line) => /^(sous )?(total|totaux)\b/.test(fold(line.name));
export const wasMade = (l: Line) => {
  if (!l.departure) return false;
  const back = l.return ?? new Date(Date.parse(`${l.departure}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);
  return back < today();
};

export const stateOf = (row: Row, line: Line): State =>
  row.out ? "out" : line.issue ? "bad" : !row.match.contact && row.match.namesakes.length > 0 && row.same === undefined ? "ask" : "ok";

const nameKey = (l: Line) => fold(`${l.first ?? ""} ${l.last ?? ""}`).split(" ").sort().join(" ");
const phoneKey = (p: string) => p.replace(/\D/g, "").replace(/^(0033|33|0)(?=[1-9]\d{8}$)/, "");

/** Which lines are the same person: same email or phone, or the same name when one of them gives neither. `contact`: who they already are in the CRM. */
export function people(rows: { row: Row; line: Line }[]): Map<number, { key: string; contact: number | null }> {
  const parent = new Map<number, number>(rows.map(({ row }) => [row.id, row.id]));
  const root = (id: number): number => { while (parent.get(id) !== id) id = parent.get(id)!; return id; };
  const join = (a: number, b: number) => parent.set(root(a), root(b));
  const seen = new Map<string, number>();
  const link = (key: string, id: number) => { const was = seen.get(key); if (was !== undefined) join(id, was); else seen.set(key, id); };
  const byName = new Map<string, { row: Row; line: Line }[]>();
  for (const r of rows) {
    const { row, line } = r;
    if (line.email) link(`e${line.email.toLowerCase()}`, row.id);
    if (line.phone) link(`t${phoneKey(line.phone)}`, row.id);
    const c = row.match.contact?.id ?? (typeof row.same === "number" ? row.same : null);
    if (c) link(`c${c}`, row.id);
    byName.set(nameKey(line), [...(byName.get(nameKey(line)) ?? []), r]);
  }
  for (const same of byName.values()) {
    const reachable = same.filter((r) => r.line.email || r.line.phone);
    const alone = same.filter((r) => !r.line.email && !r.line.phone);
    alone.slice(1).forEach((r) => join(r.row.id, alone[0].row.id));
    // Two different people share this name: nothing says which one it is.
    if (alone.length && new Set(reachable.map((r) => root(r.row.id))).size === 1) join(alone[0].row.id, reachable[0].row.id);
  }
  const contact = new Map<number, number>();
  for (const { row } of rows) {
    const c = row.match.contact?.id ?? (typeof row.same === "number" ? row.same : null);
    if (c && !contact.has(root(row.id))) contact.set(root(row.id), c);
  }
  return new Map(rows.map(({ row }) => [row.id, { key: `p${root(row.id)}`, contact: contact.get(root(row.id)) ?? null }]));
}

export const startRows = (table: Table): Row[] => table.rows.map((r, i) => ({ id: i + 1, line: r.line, cells: r.cells, fixed: {}, out: false, match: NOBODY }));

/** What the CRM needs to recognise someone. */
export const identity = (l: Line) => ({ first_name: l.first, last_name: l.last, email: l.email, phone: l.phone, departure_on: l.departure });

/** The same client, departure, trip and price written twice. */
export const twinKey = (l: Line) => [nameKey(l), l.email ?? "", l.phone ?? "", l.departure, fold(l.trip ?? ""), l.total, l.issue?.text ?? ""].join("|");

export const payload = ({ row, line }: { row: Row; line: Line }, who: { key: string; contact: number | null }) => ({
  line: row.line, client: who.key, contact_id: who.contact, civility: line.civility, first_name: line.first, last_name: line.last,
  email: line.email, phone: line.phone, address: line.address, country: line.country, notes: line.notes,
  trip: line.departure
    ? { name: line.trip, departure_on: line.departure, return_on: line.return, sold_on: line.sold, travelers: line.travelers ?? 1, total_cents: line.total, paid_cents: line.paid, again: row.why === "already" }
    : null,
});
