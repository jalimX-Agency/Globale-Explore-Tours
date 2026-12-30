"use server";

import { crmFetch, CrmApiError } from "@/lib/crm";
import type { ReportLines, ReportSplit } from "@/lib/crm-types";
import type { Period } from "@/lib/report";
import type { FormState } from "../actions";

// Each call carries the person's own CRM token: the CRM decides what they may see.

/** What is behind one line of the report; null when the CRM does not answer. */
export async function loadLines({ from, to, month }: Period, by: ReportSplit, key: string): Promise<ReportLines | null> {
  try {
    return await crmFetch<ReportLines>("/reports/lines", { query: { from, to, month: month ?? undefined, by, key } });
  } catch (e) {
    if (e instanceof CrmApiError || e instanceof TypeError) return null;
    throw e;
  }
}

export async function askReport(message: string): Promise<FormState> {
  try {
    await crmFetch("/reports/ask", { method: "POST", body: { message } });
    return { ok: true };
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.message };
  }
}
