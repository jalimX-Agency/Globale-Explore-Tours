// Server-only: turns rows into a file Excel opens. The .xlsx is written by hand (a zip of a few XML files):
// a library would weigh more than what these plain tables need.
import { crc32, deflateRawSync } from "node:zlib";
import type { SheetData } from "@/lib/crm-types";
import { frDay } from "@/lib/quote";

type Column = SheetData["columns"][number];
type Cell = SheetData["rows"][number][number];

// Someone else chose this text (a client, a visitor): a spreadsheet must not run it as a formula.
const quoted = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;

function csvCell(value: Cell, type: Column[1]): string {
  if (value === null || value === "") return "";
  if (type === "money") return (Number(value) / 100).toFixed(2).replace(".", ",");
  if (type === "number") return String(value).replace(".", ",");
  return quoted(type === "date" ? frDay(String(value)) : String(value));
}

/** Semicolons, decimal commas and a BOM: what a French Excel expects. */
export function toCsv({ columns, rows }: SheetData): string {
  const lines = [columns.map(([label]) => quoted(label)), ...rows.map((r) => r.map((v, i) => csvCell(v, columns[i][1])))];
  return "\ufeff" + lines.map((l) => l.join(";")).join("\r\n") + "\r\n";
}

const xml = (s: string) =>
  // These characters would make the whole file unreadable.
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
const STYLE = { text: 0, header: 1, date: 2, money: 3, number: 0 };

function xlsxCell(ref: string, value: Cell, type: Column[1]): string {
  if (value === null || value === "") return "";
  if (type === "text") return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(String(value))}</t></is></c>`;
  const n = type === "date" ? Date.parse(`${String(value).slice(0, 10)}T00:00:00Z`) / 86_400_000 + 25_569 : type === "money" ? Number(value) / 100 : Number(value);
  return `<c r="${ref}" s="${STYLE[type]}"><v>${n}</v></c>`;
}

function worksheet({ columns, rows }: SheetData): string {
  const width = ([label, type]: Column, i: number) =>
    Math.min(48, Math.max(label.length + 4, type === "text" ? Math.max(0, ...rows.map((r) => String(r[i] ?? "").length)) + 2 : 13));
  const area = `A1:${letter(columns.length - 1)}${rows.length + 1}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${width(c, i)}" customWidth="1"/>`).join("")}</cols><sheetData>` +
    `<row r="1">${columns.map(([label], i) => `<c r="${letter(i)}1" s="${STYLE.header}" t="inlineStr"><is><t>${xml(label)}</t></is></c>`).join("")}</row>` +
    rows.map((r, y) => `<row r="${y + 2}">${r.map((v, i) => xlsxCell(`${letter(i)}${y + 2}`, v, columns[i][1])).join("")}</row>`).join("") +
    `</sheetData><autoFilter ref="${area}"/></worksheet>`;
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";
const STYLES = `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/></numFmts>` +
  `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
  `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFEDEC"/></patternFill></fill></fills>` +
  `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
  `<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`;

/** One workbook, one sheet per subject. */
export function toXlsx(sheets: SheetData[]): Buffer {
  const part = (n: number) => `worksheets/sheet${n + 1}.xml`;
  return zip([
    ["[Content_Types].xml", `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/${part(i)}" ContentType="${TYPE}.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${HEAD}<Relationships xmlns="${PKG}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="${part(i)}"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", STYLES],
    ...sheets.map((s, i): [string, string] => [`xl/${part(i)}`, worksheet(s)]),
  ]);
}

export function zip(files: [name: string, content: string | Buffer][]): Buffer {
  const DAY = 0x21; // 1 January 1980: the format needs a date, and nobody reads this one
  const body: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const [name, content] of files) {
    const raw = typeof content === "string" ? Buffer.from(content, "utf8") : content;
    const packed = deflateRawSync(raw);
    const path = Buffer.from(name, "utf8");
    const about = Buffer.alloc(26); // what the entry and the index both say
    about.writeUInt16LE(20, 0);
    about.writeUInt16LE(0x0800, 2);
    about.writeUInt16LE(8, 4);
    about.writeUInt16LE(DAY, 8);
    about.writeUInt32LE(crc32(raw), 10);
    about.writeUInt32LE(packed.length, 14);
    about.writeUInt32LE(raw.length, 18);
    about.writeUInt16LE(path.length, 22);
    const entry = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), about, path, packed]);
    const rest = Buffer.alloc(14);
    rest.writeUInt32LE(at, 10);
    index.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), about, rest, path]));
    body.push(entry);
    at += entry.length;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, list, end]);
}
