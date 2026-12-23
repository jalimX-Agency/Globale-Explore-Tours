"use server";

import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { assertSiteAdmin } from "@/lib/crm-admin";
import { flushToCrm } from "@/lib/crm-intake";
import { inDays, type TravelRequest } from "@/lib/crm-types";

export async function moveRequest(
  id: number,
  stage: string,
  lostReason?: string,
): Promise<{ ok: true; request: TravelRequest } | { ok: false; error: string }> {
  await assertSiteAdmin();
  try {
    const request = await crmFetch<TravelRequest>(`/requests/${id}/stage`, { method: "POST", body: { stage, lost_reason: lostReason || null } });
    revalidatePath("/admin/crm", "layout"); // the menu counts new requests
    return { ok: true, request };
  } catch (e) {
    if (e instanceof CrmApiError && e.status === 422) return { ok: false, error: e.message };
    throw e;
  }
}

export async function deleteRequest(id: number): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertSiteAdmin();
  try {
    await crmFetch(`/requests/${id}`, { method: "DELETE" });
  } catch (e) {
    if (e instanceof CrmApiError && e.status === 422) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath("/admin/crm", "layout");
  return { ok: true };
}

export type RequestsBulk = { action: "follow_up"; days: number } | { action: "stage"; stage: string; reason?: string } | { action: "delete" };

/** One action on the ticked requests. `kept`: the people whose request could not follow, for the message. */
export async function bulkRequests(ids: number[], what: RequestsBulk): Promise<{ done: number; kept: string[]; requests: TravelRequest[]; error?: never } | { error: string }> {
  await assertSiteAdmin();
  try {
    const res = await crmFetch<{ done: number; kept: string[]; requests: TravelRequest[] }>("/requests/bulk", {
      method: "POST",
      body: {
        ids,
        action: what.action,
        ...(what.action === "follow_up" && { next_follow_up_at: inDays(what.days) }),
        ...(what.action === "stage" && { stage: what.stage, lost_reason: what.reason ?? null }),
      },
    });
    revalidatePath("/admin/crm", "layout");
    return res;
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.message };
  }
}

export async function importFromSite() {
  await assertSiteAdmin();
  const result = await flushToCrm({ history: true });
  revalidatePath("/admin/crm/demandes");
  revalidatePath("/admin/crm/messages");
  return result;
}
