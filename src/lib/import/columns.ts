// What each column of someone's file means. Nothing here depends on one agency's titles or on their order.
import type { Cell, Sheet } from "./read";

export type Field =
  | "name" | "first" | "last" | "email" | "phone" | "address" | "country"
  | "trip" | "departure" | "return" | "travelers" | "total" | "paid" | "sold"
  | "notes" | "";

export const FIELDS: { group: string; items: [Field, string][] }[] = [
  { group: "Client", items: [["name", "Nom complet"], ["first", "Prénom"], ["last", "Nom"], ["email", "Email"], ["phone", "Téléphone"], ["address", "Adresse"], ["country", "Pays"]] },
  { group: "Voyage", items: [["trip", "Voyage ou destination"], ["departure", "Date de départ"], ["return", "Date de retour"], ["travelers", "Nombre de voyageurs"], ["total", "Prix total"], ["paid", "Montant payé"], ["sold", "Date de vente"]] },
  { group: "Autre", items: [["notes", "Garder dans les notes"], ["", "Ne pas importer"]] },
];
export const LABEL = Object.fromEntries(FIELDS.flatMap((g) => g.items)) as Record<Field, string>;

/** `sure`: the title says it. `guess`: the values do, or the title could mean two things; the person has to agree. */
export type Column = { title: string; at: number; field: Field; how: "sure" | "guess" | "unknown"; samples: string[] };
export type Answers = { date?: "fr" | "us"; paid?: "yes" | "unknown" };
export type Table = { headerLine: number | null; columns: Column[]; rows: { line: number; cells: Cell[] }[] };
/** How the columns of an earlier file were read. */
export type Remembered = { columns: { title: string; field: Field }[]; answers: Answers | null };

export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Order matters: "Montant payé" is what was paid before it is an amount, "Date de vente" a sale before it is a date.
const TITLES: [Field, RegExp, RegExp?][] = [
  ["", /^pourquoi$/],
  ["notes", /\b(reste|solde|restant|balance)\b/],
  ["email", /mail|courriel/],
  ["phone", /^(tel|telephone|gsm|portable|mobile|whatsapp|phone|n tel|no tel|num\w* (de )?(tel|portable|mobile))/],
  ["sold", /^(vente|vendu|facture le|reserve le|booking date|date (de |d |du )?(la )?(vente|facture|facturation|reservation|commande|signature))/],
  ["paid", /\b(payes?|payees?|regles?|reglees?|encaisses?|verses?|paid|recu)\b/, /\b(acomptes?|arrhes|avances?)\b/],
  ["departure", /^(departs?|aller|du|debut|departure|start|check ?in|date (de |d |du )?(depart|debut|voyage|sejour|aller|arrivee))\b/, /^(dates?|arrivee)$/],
  ["return", /^(retours?|au|fin|return|end|check ?out|date (de |d |du )?(retour|fin))\b/],
  ["first", /^(prenoms?|first name|given name)$/],
  ["last", /^(noms?|nom de famille|last name|family name|surname)$/],
  ["name", /^(clients?|noms? (du |de la |des )?clients?|nom complet|noms? et? ?prenoms?|prenoms? et? ?noms?|voyageur|passager|full name|name|customer|raison sociale)$/],
  ["travelers", /^(pax|nb|nbre|nombre|personnes?|voyageurs|participants?|travell?ers|adultes)\b/],
  ["total", /^(montants?|total|prix|ca|tarif|amount|price)\b/],
  ["trip", /^(voyages?|circuits?|destinations?|sejours?|produits?|programme|prestation|formule|trip|tour)\b/],
  ["country", /^(pays|country)\b/],
  ["address", /^(adresse|address|ville|city)\b/],
];

const byTitle = (title: string): { field: Field; sure: boolean } | null => {
  const t = fold(title);
  if (!t) return null;
  for (const [field, clear, unclear] of TITLES) {
    if (clear.test(t)) return { field, sure: true };
    if (unclear?.test(t)) return { field, sure: false };
  }
  return null;
};

const isEmail = (s: string) => /^[^\s@]+@[^\s@]+$/.test(s);
const isPhone = (s: string) => /^[+(]?[\d\s().\/-]{8,}$/.test(s) && /^\d{9,15}$/.test(s.replace(/\D/g, "")) && !/^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(s);

const letters = (i: number): string => (i >= 26 ? letters(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

/** The row of titles is often under the agency's name, a date or an empty line. */
function headerAt(rows: Cell[][]): number | null {
  let best: number | null = null;
  let top = 0;
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const filled = rows[i].filter((c) => c.text);
    const titles = new Set(filled.map((c) => (c.number === undefined && !c.day ? byTitle(c.text)?.field : undefined)).filter((f) => f !== undefined)).size;
    const looksLikeData = filled.some((c) => c.day || c.number !== undefined || isEmail(c.text) || isPhone(c.text));
    const score = looksLikeData ? 0 : titles * 3 + Math.min(filled.length, 3);
    if (titles > 0 && score > top) [best, top] = [i, score];
  }
  if (best !== null) return best;
  // No title we know: the first full row of words, unless it is already someone's line.
  const i = rows.findIndex((r) => r.filter((c) => c.text).length > 1);
  return i >= 0 && rows[i].every((c) => c.number === undefined && !c.day && !isEmail(c.text) && !isPhone(c.text)) ? i : null;
}

export function readTable(sheet: Sheet, earlier: Remembered[]): Table & { remembered: Answers | true | null } {
  const at = headerAt(sheet.rows);
  const rows = sheet.rows.map((cells, i) => ({ line: i + 1, cells })).slice(at === null ? 0 : at + 1).filter((r) => r.cells.some((c) => c.text));
  const width = Math.max(0, ...rows.map((r) => r.cells.length), at === null ? 0 : sheet.rows[at].length);
  const used = new Set<Field>();
  const columns: Column[] = [];
  for (let x = 0; x < width; x++) {
    const title = at === null ? "" : (sheet.rows[at][x]?.text ?? "");
    const samples: string[] = [];
    for (const r of rows) {
      const t = r.cells[x]?.text;
      if (t && !samples.includes(t) && samples.push(t) === 20) break;
    }
    if (!title && !samples.length) continue;
    columns.push({ title: title || `Colonne ${letters(x)}`, at: x, field: "notes", how: "unknown", samples });
  }

  // The same columns as an earlier file (this one may have more): what was decided then still holds.
  const known = earlier.find((e) => e.columns.length > 0 && e.columns.every((c) => columns.some((d) => d.title === c.title)));
  const before = new Map(known?.columns.map((c) => [c.title, c.field]));
  for (const c of columns) {
    const was = before.get(c.title);
    if (was !== undefined) {
      [c.field, c.how] = [was, "sure"];
      if (was && was !== "notes") used.add(was);
    }
  }
  const give = (c: Column, field: Field, sure: boolean) => {
    if (field && field !== "notes" && used.has(field)) return;
    used.add(field);
    [c.field, c.how] = [field, sure ? "sure" : "guess"];
  };
  // A clear title wins over an unclear one further left.
  for (const sure of [true, false]) {
    for (const c of columns) {
      if (c.how !== "unknown" || before.has(c.title)) continue;
      const found = byTitle(c.title);
      if (found?.sure === sure) give(c, found.field, sure);
    }
  }
  for (const c of columns) {
    if (c.how !== "unknown" || !c.samples.length) continue;
    if (c.samples.every(isEmail)) give(c, "email", false);
    else if (c.samples.every(isPhone)) give(c, "phone", false);
  }
  return { headerLine: at === null ? null : at + 1, columns, rows, remembered: known ? (known.answers ?? true) : null };
}

export const has = (columns: Column[], field: Field) => columns.some((c) => c.field === field);
export const isTwice = (columns: Column[], c: Column) => !!c.field && c.field !== "notes" && columns.filter((d) => d.field === c.field).length > 1;
export const withTrips = (columns: Column[]) => has(columns, "departure");

/** What stops the next step, if anything, and the column to go to. */
export function blocking(columns: Column[]): { text: string; at?: number } | null {
  const twice = columns.find((c) => isTwice(columns, c));
  if (twice) return { text: "Deux colonnes ont le même sens.", at: twice.at };
  if (!has(columns, "name") && !has(columns, "last")) return { text: "Indiquez la colonne du nom du client." };
  const trip = columns.find((c) => ["trip", "return", "travelers", "total", "paid", "sold"].includes(c.field));
  if (trip && !withTrips(columns)) return { text: "Indiquez la date de départ, ou gardez les colonnes du voyage dans les notes.", at: trip.at };
  return null;
}

const DAY_MONTH = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ]\d{2,4}\b/;

/** "03/04/2024" can be two days. Another date of the file often settles it; otherwise only the person knows. */
export function dateOrder(table: Pick<Table, "columns" | "rows">): { order: "fr" | "us"; doubt: string | null } {
  let doubt: string | null = null;
  let us = false;
  for (const c of table.columns.filter((c) => ["departure", "return", "sold"].includes(c.field))) {
    for (const r of table.rows) {
      const cell = r.cells[c.at];
      const m = cell && !cell.day ? DAY_MONTH.exec(cell.text) : null;
      if (!m) continue;
      const [a, b] = [Number(m[1]), Number(m[2])];
      if (a > 12) return { order: "fr", doubt: null };
      if (b > 12) us = true;
      else if (a !== b) doubt ??= cell.text;
    }
  }
  return us ? { order: "us", doubt: null } : { order: "fr", doubt };
}
