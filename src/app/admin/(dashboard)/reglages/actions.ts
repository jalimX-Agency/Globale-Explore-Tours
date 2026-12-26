"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { sendBankAccountAlert, type BankAlert } from "@/lib/bank-alert";
import { crmFetch, CrmApiError } from "@/lib/crm";
import type { BankSettings } from "@/lib/crm-types";

export type BankForm = { iban: string; bic: string; holder: string; bank: string; password: string };
export type BankResult = { ok: true; alerted: boolean | null; error?: never; field?: never } | { ok?: never; error: string; field?: keyof BankForm };

/** The CRM checks the account, the password and the rights; the direction is then told by email. */
export async function saveBankAccount(form: BankForm): Promise<BankResult> {
  let alert: BankAlert | null;
  try {
    ({ alert } = await crmFetch<BankSettings & { alert: BankAlert | null }>("/bank-account", { method: "PUT", body: form }));
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    const [field, texts] = Object.entries((e.body?.errors ?? {}) as Record<string, string[]>)[0] ?? [];
    return { error: texts?.[0] ?? e.message, field: field as keyof BankForm | undefined };
  }
  // The account is saved: a refused alert must not look like a failure, but it must be said.
  const alerted = alert ? await sendBankAccountAlert(alert, randomUUID()) : null;
  revalidatePath("/admin", "layout");
  return { ok: true, alerted };
}

/** Told by phone or otherwise: noted on the client's record. */
export async function markTold(contactId: number): Promise<{ error?: string }> {
  try {
    await crmFetch(`/bank-account/told/${contactId}`, { method: "POST" });
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.message };
  }
  revalidatePath("/admin/reglages/banque");
  return {};
}
