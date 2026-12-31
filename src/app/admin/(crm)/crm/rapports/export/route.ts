import type { NextRequest } from "next/server";
import { crmFetch, CrmApiError } from "@/lib/crm";
import type { ReportSheet, SheetData } from "@/lib/crm-types";
import { toCsv, toXlsx } from "@/lib/spreadsheet";

const FILE = { ventes: "ventes", paiements: "paiements-recus", commissions: "commissions", demandes: "demandes" };

/** The file of "Exporter". The CRM checks who asks, chooses the lines and logs it. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const get = (k: string) => q.get(k) ?? undefined;
  try {
    const { from, to, sheets } = await crmFetch<{ from: string; to: string; sheets: (SheetData & { key: ReportSheet })[] }>("/reports/export", {
      query: { from: get("from"), to: get("to"), month: get("month"), sheets: get("sheets") },
    });
    const csv = get("format") === "csv";
    if (csv && sheets.length !== 1) return new Response("Un fichier CSV ne contient qu'un sujet.", { status: 422 });
    const name = `${sheets.length === 1 ? FILE[sheets[0].key] : "rapport"}-${from}-au-${to}.${csv ? "csv" : "xlsx"}`;
    return new Response(csv ? toCsv(sheets[0]) : new Uint8Array(toXlsx(sheets)), {
      headers: {
        "content-type": csv ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${name}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e;
    const mine = e instanceof CrmApiError && [403, 422].includes(e.status);
    return new Response(mine ? e.message : "Le CRM n'a pas répondu. Réessayez.", { status: mine ? e.status : 502 });
  }
}
