import { crmFetch, CrmApiError } from "@/lib/crm";
import type { SheetData } from "@/lib/crm-types";
import { toXlsx } from "@/lib/spreadsheet";

/** The file of the Journal. The CRM checks who asks, chooses the lines and notes the export. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  try {
    const { date, sheet } = await crmFetch<{ date: string; sheet: SheetData }>("/journal/export", { method: "POST", body });
    return new Response(new Uint8Array(toXlsx([sheet])), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="journal-${date}.xlsx"`,
        "x-lines": String(sheet.rows.length),
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e;
    const mine = e instanceof CrmApiError && [403, 422].includes(e.status);
    return new Response(mine ? e.message : "Le CRM n'a pas répondu. Réessayez.", { status: mine ? e.status : 502 });
  }
}
