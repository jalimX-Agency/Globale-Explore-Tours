"use server";

import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { assertSiteAdmin } from "@/lib/crm-admin";
import type { SiteMessage } from "@/lib/crm-types";

export async function setMessageRead(id: number, read: boolean) {
  await assertSiteAdmin();
  await crmFetch(`/messages/${id}`, { method: "PATCH", body: { read } });
  revalidatePath("/admin/crm", "layout"); // the menu counts unread messages
}

export async function deleteMessage(id: number) {
  await assertSiteAdmin();
  await crmFetch(`/messages/${id}`, { method: "DELETE" });
  revalidatePath("/admin/crm", "layout");
}

export async function bulkMessages(ids: number[], action: "read" | "unread" | "delete"): Promise<{ done: number; error?: never } | { error: string }> {
  await assertSiteAdmin();
  try {
    const res = await crmFetch<{ done: number }>("/messages/bulk", { method: "POST", body: { ids, action } });
    revalidatePath("/admin/crm", "layout");
    return res;
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.message };
  }
}

export async function createRequestFromMessage(id: number): Promise<number> {
  await assertSiteAdmin();
  const message = await crmFetch<SiteMessage>(`/messages/${id}/request`, { method: "POST" });
  revalidatePath("/admin/crm", "layout");
  return message.contact_id!;
}
