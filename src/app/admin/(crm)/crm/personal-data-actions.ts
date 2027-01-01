"use server";

import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { assertSiteAdmin } from "@/lib/crm-admin";
import { REGISTER, RETENTION, type Durations, type Situation } from "@/lib/personal-data";

type Answer<T> = { data: T; error?: never } | { data?: never; error: string };

async function ask<T>(path: string, method = "GET", body?: unknown): Promise<Answer<T>> {
  await assertSiteAdmin();
  try {
    return { data: await crmFetch<T>(path, { method, body }) };
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.message };
  }
}

const of = (id: number) => `/contacts/${Number(id)}/personal-data`;
const contact = (id: number) => revalidatePath(`/admin/crm/prospects/${Number(id)}`);

export const loadSituation = async (id: number) => ask<Situation>(of(id));

export async function refuseOffers(id: number, refused: boolean) {
  const res = await ask<null>(`${of(id)}/offers`, "PUT", { refused });
  if (!res.error) contact(id);
  return res;
}

export async function eraseLater(id: number) {
  const res = await ask<{ remind_on: string }>(`${of(id)}/later`, "POST");
  if (!res.error) contact(id);
  return res;
}

export async function dropErasure(id: number) {
  const res = await ask<null>(`${of(id)}/later`, "DELETE");
  if (!res.error) contact(id);
  return res;
}

/** The page behind is not refreshed here: the address must stay on screen until the person has been told. */
export const erasePerson = async (id: number) => ask<{ result: "erased" | "anonymized" }>(`${of(id)}/erase`, "POST", { verified: true });

export async function keepRecords(ids: number[], why: string) {
  const res = await ask<{ done: number }>("/personal-data/keep", "POST", { ids, why });
  if (!res.error) revalidatePath(RETENTION);
  return res;
}

export async function anonymizeRecords(ids: number[]) {
  const res = await ask<{ done: number; left: number }>("/personal-data/anonymize", "POST", { ids });
  if (!res.error) revalidatePath("/admin/crm", "layout");
  if (!res.error) revalidatePath(RETENTION);
  return res;
}

export async function saveDurations(durations: Durations) {
  const res = await ask<{ due: number }>("/personal-data/durations", "PUT", durations);
  if (!res.error) revalidatePath(RETENTION);
  return res;
}

export async function saveCompany(key: string, values: { country: string | null; agreed_on: string | null }) {
  const res = await ask<unknown>(`/personal-data/register/${encodeURIComponent(key)}`, "PUT", values);
  if (!res.error) revalidatePath(REGISTER);
  return res;
}
