"use server";

import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { assertSiteAdmin } from "@/lib/crm-admin";

export async function deleteSubscribers(ids: number[]): Promise<{ done: number; error?: never } | { error: string }> {
  await assertSiteAdmin();
  try {
    const res = await crmFetch<{ done: number }>("/newsletter/delete", { method: "POST", body: { ids } });
    revalidatePath("/admin/crm/abonnes");
    return res;
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.message };
  }
}
