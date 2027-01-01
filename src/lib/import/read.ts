// Runs in the browser: the file never leaves the computer, only the lines that are imported do.
// An .xlsx is a zip of XML files; the browser already knows how to open both.

/** `text` as the person sees it; `day` and `number` when the spreadsheet says so itself, which leaves nothing to guess. */
export type Cell = { text: string; day?: string; number?: number };
export type Sheet = { name: string; rows: Cell[][] };

/** What went wrong and what to do about it, ready to be shown. */
export class UnreadableFile extends Error {
  constructor(public title: string, public help: string) {
    super(title);
  }
}

const MAX_BYTES = 10 * 1024 * 1024;
const RESAVE = "Ouvrez-le dans Excel, choisissez « Enregistrer sous », puis « Classeur Excel (.xlsx) », et choisissez le nouveau fichier.";

export async function readSheets(file: File): Promise<Sheet[]> {
  const name = `« ${file.name} »`;
  if (file.size === 0) throw new UnreadableFile(`${name} est vide.`, "Choisissez un autre fichier.");
  if (file.size > MAX_BYTES) throw new UnreadableFile(`${name} dépasse 10 Mo.`, "Enlevez les images et les feuilles inutiles, ou coupez-le en deux.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const starts = (...b: number[]) => b.every((x, i) => bytes[i] === x);

  // The old Excel format, and the envelope Excel puts around a protected file, start the same way.
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) {
    const locked = new TextDecoder("latin1").decode(bytes).includes([..."EncryptedPackage"].join("\0"));
    throw locked
      ? new UnreadableFile(`${name} est protégé par un mot de passe.`, "Ouvrez-le dans Excel, enregistrez-le sans mot de passe, puis choisissez-le de nouveau.")
      : new UnreadableFile(`${name} est dans l'ancien format Excel (.xls).`, RESAVE);
  }
  let sheets: Sheet[];
  if (starts(0x50, 0x4b)) {
    try {
      sheets = await readXlsx(bytes);
    } catch (e) {
      console.error("Unreadable spreadsheet", e);
      throw new UnreadableFile(`${name} ne se lit pas comme un fichier Excel.`, RESAVE);
    }
  } else if (starts(0x25, 0x50, 0x44, 0x46) || (!starts(0xff, 0xfe) && !starts(0xfe, 0xff) && bytes.subarray(0, 4096).includes(0))) {
    throw new UnreadableFile(`${name} n'est ni un fichier Excel ni un CSV.`, "Un PDF ou une photo ne peut pas être importé. Choisissez le fichier Excel d'origine.");
  } else {
    sheets = [{ name: "", rows: readCsv(decode(bytes)) }];
  }
  sheets = sheets.filter((s) => s.rows.some((r) => r.some((c) => c.text)));
  if (!sheets.length) throw new UnreadableFile(`${name} ne contient aucune ligne.`, "Vérifiez que c'est le bon fichier.");
  return sheets;
}

// ---- CSV -------------------------------------------------------------------------------------------------------

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes); // what a French Excel writes by default
  }
}

function readCsv(text: string): Cell[][] {
  const named = /^sep=(.)\r?\n/i.exec(text);
  if (named) text = text.slice(named[0].length);
  const sep = named?.[1] ?? separator(text);
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let value = "";
  let quoted = false;
  const endCell = () => { row.push({ text: value.trim() }); value = ""; };
  const endRow = () => { endCell(); rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (text[i + 1] === '"') { value += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !value.trim()) { quoted = true; value = ""; }
    else if (c === sep) endCell();
    else if (c === "\n") endRow();
    else if (c === "\r") { if (text[i + 1] !== "\n") endRow(); }
    else value += c;
  }
  if (value || row.length) endRow();
  return rows;
}

/** The one that cuts the first lines into the same number of pieces, the more pieces the better. */
function separator(text: string): string {
  const lines = text.slice(0, 20_000).replace(/"[^"]*"/g, "").split(/\r\n|\r|\n/).filter((l) => l.trim()).slice(0, 15);
  const score = (s: string) => {
    const counts = lines.map((l) => l.split(s).length - 1);
    const usual = counts.toSorted((a, b) => a - b)[Math.floor(counts.length / 2)] ?? 0;
    return usual * counts.filter((n) => n === usual).length;
  };
  return [";", "\t", ",", "|"].reduce((best, s) => (score(s) > score(best) ? s : best));
}

// ---- Excel -----------------------------------------------------------------------------------------------------

async function unzip(bytes: Uint8Array): Promise<(path: string) => Promise<string | null>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("no zip index");
  const entries = new Map<string, { at: number; size: number; method: number }>();
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error("broken zip index");
    const long = view.getUint16(at + 28, true);
    const path = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + long)).replaceAll("\\", "/").replace(/^\//, "");
    entries.set(path.toLowerCase(), { at: view.getUint32(at + 42, true), size: view.getUint32(at + 20, true), method: view.getUint16(at + 10, true) });
    at += 46 + long + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return async (path) => {
    const e = entries.get(path.toLowerCase());
    if (!e) return null;
    const from = e.at + 30 + view.getUint16(e.at + 26, true) + view.getUint16(e.at + 28, true);
    const data = bytes.slice(from, from + e.size);
    if (e.method === 0) return new TextDecoder().decode(data);
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  };
}

// Some programs write <x:row> where Excel writes <row>.
const all = (of: Document | Element, tag: string) => [...of.getElementsByTagNameNS("*", tag)];
const first = (of: Document | Element, tag: string) => of.getElementsByTagNameNS("*", tag)[0];

/** A cell can hold several runs of text; what it says out loud in Japanese (`rPh`) is not part of them. */
const textOf = (e: Element | undefined) => (e ? all(e, "t").filter((t) => t.parentElement?.localName !== "rPh").map((t) => t.textContent ?? "").join("") : "");

const DATES = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 34, 35, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58]);

async function readXlsx(bytes: Uint8Array): Promise<Sheet[]> {
  const open = await unzip(bytes);
  const parse = async (path: string) => {
    const xml = await open(path);
    if (xml === null) return null;
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error(`unreadable ${path}`);
    return doc;
  };
  const book = await parse("xl/workbook.xml");
  const links = await parse("xl/_rels/workbook.xml.rels");
  if (!book || !links) throw new Error("not a workbook");
  const strings = all((await parse("xl/sharedStrings.xml")) ?? new Document(), "si").map(textOf);

  const styles = await parse("xl/styles.xml");
  const formats = new Map(styles ? all(styles, "numFmt").map((f) => [f.getAttribute("numFmtId"), f.getAttribute("formatCode") ?? ""]) : []);
  const isDay = (id: string | null) => {
    const code = formats.get(id);
    // Quoted words and [colours] are not part of the format; a time alone is not a day.
    return code === undefined ? DATES.has(Number(id)) : /[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""));
  };
  const cellFormats = styles ? first(styles, "cellXfs") : undefined;
  const days = cellFormats ? all(cellFormats, "xf").map((x) => isDay(x.getAttribute("numFmtId"))) : [];
  const from = ["1", "true"].includes(first(book, "workbookPr")?.getAttribute("date1904") ?? "") ? 24_107 : 25_569;

  const sheets: Sheet[] = [];
  const listed = all(book, "sheet");
  const shown = listed.filter((s) => !/hidden/i.test(s.getAttribute("state") ?? ""));
  for (const s of shown.length ? shown : listed) {
    const id = [...s.attributes].find((a) => a.localName === "id" && a.name !== "id")?.value;
    const target = all(links, "Relationship").find((r) => r.getAttribute("Id") === id)?.getAttribute("Target");
    if (!target) continue;
    const doc = await parse(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    if (!doc) continue;
    const rows: Cell[][] = [];
    for (const r of all(doc, "row")) {
      // Empty rows and cells are simply not written: their place comes from the numbers.
      const y = Number(r.getAttribute("r") ?? rows.length + 1) - 1;
      const row: Cell[] = [];
      for (const c of r.children) {
        const ref = /^[A-Z]+/.exec(c.getAttribute("r") ?? "")?.[0];
        const x = ref ? [...ref].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : row.length;
        const cell = readCell(c, strings, days, from);
        if (x < 200 && cell.text) row[x] = cell;
      }
      if (y < 20_000) rows[y] = Array.from(row, (c) => c ?? { text: "" });
    }
    sheets.push({ name: s.getAttribute("name") ?? "", rows: Array.from(rows, (r) => r ?? []) });
  }
  return sheets;
}

function readCell(c: Element, strings: string[], days: boolean[], from: number): Cell {
  const raw = first(c, "v")?.textContent ?? "";
  switch (c.getAttribute("t")) {
    case "s": return { text: (strings[Number(raw)] ?? "").trim() };
    case "inlineStr": return { text: textOf(first(c, "is")).trim() };
    case "str": return { text: raw.trim() };
    case "b": return { text: raw === "1" ? "Oui" : "Non" };
    case "e": return { text: "" }; // #N/A, #REF! : a formula that failed says nothing
    case "d": return { text: raw.slice(0, 10), day: raw.slice(0, 10) };
  }
  if (raw === "") return { text: "" };
  const number = Number(raw);
  if (!Number.isFinite(number)) return { text: raw.trim() };
  if (days[Number(c.getAttribute("s") ?? 0)] && number >= 1 && number < 80_000) {
    const day = new Date((Math.floor(number) - from) * 86_400_000).toISOString().slice(0, 10);
    return { text: day.split("-").reverse().join("/"), day };
  }
  return { text: String(Math.round(number * 1e6) / 1e6), number };
}
