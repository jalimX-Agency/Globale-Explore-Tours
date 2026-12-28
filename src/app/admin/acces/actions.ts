"use server";

import { askCrm } from "@/lib/crm-intake";

export type AccessAnswer = { email: string; name?: string; error?: never } | { error: "gone" | "down" | (string & {}) };

async function ask(path: string, body: Record<string, string>): Promise<AccessAnswer> {
  const res = await askCrm(path, body, 8000);
  if (!res) return { error: "down" };
  if (res.status === 404) return { error: "gone" };
  const data = (await res.json().catch(() => null)) as { email?: string; name?: string; errors?: Record<string, string[]> } | null;
  if (res.status === 422) return { error: Object.values(data?.errors ?? {})[0]?.[0] ?? "Ce mot de passe n'est pas accepté." };
  return res.ok && data?.email ? { email: data.email, name: data.name } : { error: "down" };
}

export async function findAccess(token: string): Promise<AccessAnswer> {
  return token.length > 0 && token.length <= 64 ? ask("access/find", { token }) : { error: "gone" };
}

/** Passwords are sent exactly as typed. */
export async function choosePassword(token: string, password: string, confirmation: string): Promise<AccessAnswer> {
  return ask("access", { token, password, password_confirmation: confirmation });
}
