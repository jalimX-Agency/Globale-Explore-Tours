"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import type { CrmRole, Person } from "@/lib/account";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { assertSiteAdmin } from "@/lib/crm-admin";
import { sendAccessEmail, sendAccountChangeEmail, type Invite } from "@/lib/email";
import type { FormState } from "@/app/admin/(crm)/crm/actions";

const PAGE = "/admin/reglages/equipe";

/** `field`: the box to correct. `mailed`: undefined when there was nothing to send. */
export type TeamResult = FormState & { field?: string; mailed?: boolean };
export type Moved = Record<string, { trips: number[]; requests: number[]; tasks: number[] }>;
type Told = Parameters<typeof sendAccountChangeEmail>[0];

async function attempt<T extends object>(work: () => Promise<T>): Promise<TeamResult & Partial<T>> {
  await assertSiteAdmin();
  try {
    const res = await work();
    revalidatePath(PAGE);
    revalidatePath("/admin/crm/apporteurs", "layout");
    return { ok: true, ...res };
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    const [field, texts] = Object.entries((e.body?.errors ?? {}) as Record<string, string[]>)[0] ?? [];
    return { error: texts?.[0] ?? e.message, field } as TeamResult & Partial<T>;
  }
}

/** What is saved stays saved when the email does not leave: the page says so. */
async function mail(work: () => Promise<boolean>): Promise<boolean> {
  try {
    return await work();
  } catch (e) {
    unstable_rethrow(e);
    console.error("Account email failed", e instanceof Error ? e.message : e);
    return false;
  }
}

export async function addPerson(values: { name: string; email: string; role: CrmRole; password?: string; commission_rate_bp?: number }): Promise<TeamResult> {
  return attempt(async () => {
    const { invite } = await crmFetch<{ invite: Invite; person: Person }>("/team", { method: "POST", body: values });
    return { mailed: await mail(() => sendAccessEmail(invite)) };
  });
}

export async function editPerson(id: number, values: { name: string; email: string; role: CrmRole; password?: string }): Promise<TeamResult> {
  return attempt(async () => {
    const { told, invite } = await crmFetch<{ told: Told | null; invite: Invite | null }>(`/team/${id}`, { method: "PUT", body: values });
    if (invite) return { mailed: await mail(() => sendAccessEmail(invite)) };
    return { mailed: told ? await mail(() => sendAccountChangeEmail(told)) : undefined };
  });
}

export async function sendLink(id: number): Promise<TeamResult> {
  return attempt(async () => {
    const { invite } = await crmFetch<{ invite: Invite }>(`/team/${id}/link`, { method: "POST" });
    return { mailed: await mail(() => sendAccessEmail(invite)) };
  });
}

export async function resetTwoFactor(id: number, password: string): Promise<TeamResult> {
  return attempt(async () => {
    const { told } = await crmFetch<{ told: Told }>(`/team/${id}/reset`, { method: "POST", body: { password } });
    return { mailed: await mail(() => sendAccountChangeEmail(told)) };
  });
}

/** Their guided visits open again, as on the first day. */
export async function restartTours(id: number): Promise<TeamResult> {
  return attempt(() => crmFetch<{ person: Person }>(`/team/${id}/tours`, { method: "POST" }));
}

export async function signOutPeople(ids: number[]): Promise<TeamResult> {
  return attempt(() => crmFetch<{ done: number }>("/team/sign-out", { method: "POST", body: { ids } }));
}

/** `to` takes over what is not finished; `moved` gives it back. */
export async function setAccess(ids: number[], active: boolean, to: number | null, moved?: Moved): Promise<TeamResult & { moved?: Moved }> {
  return attempt(() => crmFetch<{ moved: Moved }>("/team/active", { method: "POST", body: { ids, active, to, moved } }));
}
