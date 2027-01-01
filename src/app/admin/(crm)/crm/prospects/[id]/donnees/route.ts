import { crmFetch, crmFile, CrmApiError } from "@/lib/crm";
import type { SheetData } from "@/lib/crm-types";
import { toXlsx, zip } from "@/lib/spreadsheet";
import { refused } from "../../../importer/pass-on";

export const maxDuration = 60;

type Copy = { pdf: string; sheets: SheetData[]; documents: { id: number; trip_file_id: number | null; name: string }[] };

/** Two documents may carry the same name: the second becomes "… (2).pdf". */
function unique(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((given) => {
    const name = given.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-");
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n === 1 ? name : name.replace(/(\.[^.]+)?$/, ` (${n})$1`);
  });
}

/** Everything the CRM knows about one person, in one file to hand over. The CRM checks who asks and notes it. */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const no = await refused();
  if (no) return no;
  const { id } = await params;
  if (!/^\d+$/.test(id)) return Response.json({ message: "Cette fiche n'existe plus." }, { status: 404 });
  try {
    const copy = await crmFetch<Copy>(`/contacts/${id}/personal-data/copy`, { method: "POST", body: { verified: true } });
    const names = unique(copy.documents.map((d) => d.name));
    const files: [string, Buffer][] = [["donnees.pdf", Buffer.from(copy.pdf, "base64")], ["donnees.xlsx", toXlsx(copy.sheets)]];
    const missing: string[] = [];
    // A few at a time: a long-standing client may have dozens.
    for (let i = 0; i < copy.documents.length; i += 4) {
      const some = await Promise.all(copy.documents.slice(i, i + 4).map((d) => crmFile(`/${d.trip_file_id ? `trip-files/${d.trip_file_id}` : `contacts/${id}`}/documents/${d.id}/file`).catch((e) => {
        if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e; // an ended session is not a lost file
        return null;
      })));
      some.forEach((bytes, n) => (bytes ? files.push([`documents/${names[i + n]}`, Buffer.from(bytes)]) : missing.push(names[i + n])));
    }
    // Streamed: the host refuses a whole answer above a few megabytes.
    return new Response(new Blob([new Uint8Array(zip(files))]).stream(), {
      headers: {
        "content-type": "application/zip",
        "x-missing": encodeURIComponent(JSON.stringify(missing)),
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof CrmApiError) return Response.json({ message: e.status < 500 ? e.message : "Le CRM n'a pas pu préparer le dossier." }, { status: e.status });
    if (e instanceof TypeError) return Response.json({ message: "Le CRM n'a pas répondu. Réessayez." }, { status: 502 });
    throw e;
  }
}
