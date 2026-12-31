"use server";

import { revalidatePath } from "next/cache";
import type { Copy, ErasedClient, Losses, ReturnStep } from "@/lib/backup";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { assertSiteAdmin } from "@/lib/crm-admin";
import type { FormState } from "@/app/admin/(crm)/crm/actions";

// The CRM decides who may do this: only the technical administrator. A long job is a series of short calls,
// repeated by the page until the last one.

export type Answer<T> = FormState & { field?: string; data?: T };

async function ask<T>(path: string, init?: { method?: string; body?: unknown }): Promise<Answer<T>> {
  await assertSiteAdmin();
  try {
    return { ok: true, data: await crmFetch<T>(path, init) };
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    const [field, texts] = Object.entries((e.body?.errors ?? {}) as Record<string, string[]>)[0] ?? [];
    return { error: texts?.[0] ?? e.message, field };
  }
}
const post = <T>(path: string, body?: unknown) => ask<T>(path, { method: "POST", body: body ?? {} });
/** The same, for what changes other pages too. */
async function change<T>(path: string, body?: unknown) {
  const answer = await post<T>(path, body);
  if (answer.ok) revalidatePath("/admin", "layout");
  return answer;
}

export const startCopy = async () => post<Copy>("/backups");
export const advanceCopy = async (id: number) => post<Copy>(`/backups/${id}/advance`);
export const tryCopy = async (id: number) => post<{ ok: boolean }>(`/backups/${id}/trial`);
export const checkKey = async (key: string) => change<{ ok: boolean }>("/backups/key", { key });
export const erasedClients = async (copy?: number) => ask<{ data: ErasedClient[] }>(`/backups/erased${copy ? `?copy=${copy}` : ""}`);
export const recoverClients = async (clients: { id: number; copy: number }[]) => change<{ ids: number[] }>("/backups/recover", { clients });
export const lossesOf = async (id: number) => ask<Losses>(`/backups/${id}/losses`);
export const beginReturn = async (id: number, password: string, without: number[]) => post<ReturnStep>(`/backups/${id}/return`, { password, without });
export async function continueReturn() {
  const answer = await post<ReturnStep>("/backups/return");
  if (answer.data?.step === "done") revalidatePath("/admin", "layout");
  return answer;
}
