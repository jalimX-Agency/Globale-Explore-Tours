"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { assertSiteAdmin } from "@/lib/crm-admin";
import type { ApporteurDetail, BroughtBy, Payout, PayoutMethod } from "@/lib/crm-types";
import { sendAccessEmail, sendCommissionEmail } from "@/lib/email";
import type { FormState } from "../actions";

type Invite = { email: string; name: string; token: string; first: boolean };
type Saved = ApporteurDetail & { invite: Invite | null };

/** `mailed`: undefined when there was nothing to send. */
export type Outcome = FormState & { id?: number; mailed?: boolean };

function failure(e: unknown): FormState {
  if (!(e instanceof CrmApiError)) throw e;
  const errors = (e.body?.errors ?? {}) as Record<string, string[]>;
  return { error: Object.values(errors)[0]?.[0] ?? e.message };
}

/** What is saved stays saved when the email does not leave: the page says so and offers to send it again. */
async function mail(work: () => Promise<boolean>): Promise<boolean> {
  try {
    return await work();
  } catch (e) {
    unstable_rethrow(e);
    console.error("Apporteur email failed", e instanceof Error ? e.message : e);
    return false;
  }
}

export type ApporteurFields = { name: string; email: string | null; phone: string | null; commission_rate_bp: number; access: boolean };

export async function saveApporteur(id: number | null, values: ApporteurFields): Promise<Outcome> {
  await assertSiteAdmin();
  let saved: Saved;
  try {
    saved = await crmFetch<Saved>(id ? `/apporteurs/${id}` : "/apporteurs", { method: id ? "PUT" : "POST", body: values });
  } catch (e) {
    return failure(e);
  }
  const { invite } = saved;
  const mailed = invite ? await mail(() => sendAccessEmail(invite)) : undefined;
  revalidatePath("/admin/crm/apporteurs", "layout");
  return { ok: true, id: saved.id, mailed };
}

export async function sendAccess(id: number): Promise<Outcome> {
  await assertSiteAdmin();
  let invite: Invite;
  try {
    ({ invite } = await crmFetch<{ invite: Invite }>(`/apporteurs/${id}/access`, { method: "POST" }));
  } catch (e) {
    return failure(e);
  }
  const mailed = await mail(() => sendAccessEmail(invite));
  revalidatePath("/admin/crm/apporteurs", "layout");
  return { ok: true, mailed };
}

export async function setActive(ids: number[], active: boolean): Promise<FormState> {
  await assertSiteAdmin();
  try {
    await crmFetch("/apporteurs/activate", { method: "POST", body: { ids, active } });
  } catch (e) {
    return failure(e);
  }
  revalidatePath("/admin/crm/apporteurs", "layout");
  return { ok: true };
}

export type PayoutFields = { trip_ids: number[]; expected_cents: number; paid_on: string; method: PayoutMethod; invoice_number: string | null };

export async function payCommissions(id: number, values: PayoutFields, tell: boolean): Promise<Outcome> {
  await assertSiteAdmin();
  let saved: ApporteurDetail & { payout: Payout };
  try {
    saved = await crmFetch(`/apporteurs/${id}/payouts`, { method: "POST", body: values });
  } catch (e) {
    // Refused because something changed meanwhile: the list behind the window must show it.
    // Not when the CRM is down: the page could not be drawn again, and the window would be lost with it.
    if (e instanceof CrmApiError && e.status === 422) revalidatePath("/admin/crm/apporteurs", "layout");
    return failure(e);
  }
  const { name, email, payout } = saved;
  const mailed = tell && email ? await mail(() => sendCommissionEmail({ name, email, payout, access: saved.access === "used" })) : undefined;
  revalidatePath("/admin/crm/apporteurs", "layout");
  return { ok: true, id: payout.id, mailed };
}

/** A payout noted by mistake: its trips are to be paid again. */
export async function deletePayout(id: number, payout: number): Promise<FormState> {
  await assertSiteAdmin();
  try {
    await crmFetch(`/apporteurs/${id}/payouts/${payout}`, { method: "DELETE" });
  } catch (e) {
    if (e instanceof CrmApiError && e.status === 404) return { error: "Ce versement a déjà été supprimé." };
    return failure(e);
  }
  revalidatePath("/admin/crm/apporteurs", "layout");
  return { ok: true };
}

/** Who a client belongs to. Open requests follow; of the trips already sold, only the chosen ones. */
export async function attributeContact(contactId: number, apporteurId: number | null, trips: number[]): Promise<FormState> {
  await assertSiteAdmin();
  try {
    await crmFetch<{ brought_by: BroughtBy }>(`/contacts/${contactId}/apporteur`, { method: "PUT", body: { apporteur_id: apporteurId, trip_ids: trips } });
  } catch (e) {
    return failure(e);
  }
  revalidatePath("/admin/crm", "layout");
  return { ok: true };
}
