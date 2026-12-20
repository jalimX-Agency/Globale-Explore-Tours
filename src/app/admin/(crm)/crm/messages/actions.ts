"use server";

import { revalidatePath } from "next/cache";
import { crmFetch } from "@/lib/crm";
import { assertSiteAdmin } from "@/lib/crm-admin";
import type { SiteMessage } from "@/lib/crm-types";

export async function setMessageRead(id: number, read: boolean) {
  await assertSiteAdmin();
  await crmFetch(`/messages/${id}`, { method: "PATCH", body: { read } });
}

export async function deleteMessage(id: number) {
  await assertSiteAdmin();
  await crmFetch(`/messages/${id}`, { method: "DELETE" });
  revalidatePath("/admin/crm/messages");
}

export async function createRequestFromMessage(id: number): Promise<number> {
  await assertSiteAdmin();
  const message = await crmFetch<SiteMessage>(`/messages/${id}/request`, { method: "POST" });
  revalidatePath("/admin/crm/pipeline");
  return message.contact_id!;
}
