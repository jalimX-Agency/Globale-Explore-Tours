"use server";

import type { TwoFactorSetup } from "@/lib/account";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { withQr } from "@/lib/qr";
import type { FormState } from "../crm/actions";

// One's own access. Every rule is checked again by the CRM, for the signed-in person only.

type Codes = FormState & { codes?: string[] };

async function attempt<T extends object>(work: () => Promise<T>): Promise<FormState & Partial<T>> {
  try {
    return { ok: true, ...(await work()) };
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    const errors = (e.body?.errors ?? {}) as Record<string, string[]>;
    return { error: Object.values(errors)[0]?.[0] ?? e.message } as FormState & Partial<T>;
  }
}

export async function prepareTwoFactor(password: string | null): Promise<FormState & { setup?: TwoFactorSetup }> {
  return attempt(async () => ({ setup: withQr(await crmFetch<{ secret: string; uri: string }>("/me/two-factor", { method: "POST", body: { password } })) }));
}

export async function confirmTwoFactor(code: string): Promise<Codes> {
  const res = await attempt(() => crmFetch<{ codes: string[] }>("/me/two-factor/confirm", { method: "POST", body: { code } }));
  return res.error === "Ce code ne marche pas." ? { error: "Ce code ne marche pas. Attendez le suivant, et vérifiez l'heure de votre téléphone." } : res;
}

export async function newRecoveryCodes(password: string): Promise<Codes> {
  return attempt(() => crmFetch<{ codes: string[] }>("/me/recovery-codes", { method: "POST", body: { password } }));
}

export async function disableTwoFactor(password: string): Promise<FormState> {
  return attempt(async () => (await crmFetch("/me/two-factor", { method: "DELETE", body: { password } }), {}));
}

/** One device, or every other one. */
export async function signOutDevice(id: number | null): Promise<FormState> {
  return attempt(async () => (await crmFetch(id === null ? "/me/devices" : `/me/devices/${id}`, { method: "DELETE" }), {}));
}

/** Passwords are sent exactly as typed. */
export async function changePassword(current: string, password: string): Promise<FormState> {
  try {
    await crmFetch("/me/password", { method: "PUT", body: { current_password: current, password, password_confirmation: password } });
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    if (e.status === 429) return { error: "Trop de tentatives. Réessayez dans quelques minutes." };
    const errors = (e.body?.errors ?? {}) as Record<string, string[]>;
    return { error: Object.values(errors)[0]?.[0] ?? e.message };
  }
  return { ok: true };
}
