import type { SheetData } from "@/lib/crm-types";
import { toXlsx } from "@/lib/spreadsheet";
import { refused } from "../pass-on";

/** The lines left aside, with the reason of each, as a file to correct and import. Written from what the page sends: the CRM does not keep them. */
export async function POST(request: Request) {
  const no = await refused();
  if (no) return no;
  const { titles, rows } = (await request.json()) as { titles?: unknown; rows?: unknown };
  const words = (x: unknown): x is string[] => Array.isArray(x) && x.every((v) => typeof v === "string");
  if (!words(titles) || !Array.isArray(rows) || !rows.every(words) || rows.length > 5000) return new Response("Lignes illisibles.", { status: 422 });
  const sheet: SheetData = { key: "ventes", name: "Lignes laissées", columns: titles.map((t) => [t, "text"]), rows };
  return new Response(new Uint8Array(toXlsx([sheet])), {
    headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "cache-control": "private, no-store" },
  });
}
