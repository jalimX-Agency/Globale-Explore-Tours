"use server";

import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { assertSiteAdmin } from "@/lib/crm-admin";
import { flushToCrm } from "@/lib/crm-intake";
import type { TravelRequest } from "@/lib/crm-types";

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

export async function importFromSite() {
  await assertSiteAdmin();
  const result = await flushToCrm({ history: true });
  revalidatePath("/admin/crm/demandes");
  revalidatePath("/admin/crm/messages");
  return result;
}
