"use server";

import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { assertSiteAdmin } from "@/lib/crm-admin";
import type { Undoing } from "@/lib/import/types";

type Answer = { gone: Undoing; error?: never } | { gone?: never; error: string };

async function ask(id: number, method: "GET" | "POST"): Promise<Answer> {
  await assertSiteAdmin();
  try {
    return { gone: await crmFetch<Undoing>(`/imports/${id}/undo`, { method }) };
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.message };
  }
}

/** What cancelling an import would take away, to say it first. */
export const previewUndo = async (id: number) => ask(id, "GET");

export async function undoImport(id: number): Promise<Answer> {
  const res = await ask(id, "POST");
  if (res.gone) revalidatePath("/admin/crm", "layout");
  return res;
}
