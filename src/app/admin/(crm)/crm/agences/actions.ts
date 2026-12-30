"use server";

import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { assertSiteAdmin } from "@/lib/crm-admin";
import type { PartnerContact, PartnerDetail, PartnerRole, PartnerRow } from "@/lib/crm-types";
import type { FormState } from "../actions";
import { change, sentence, type TripResult } from "../dossiers/change";

/** `duplicateId`: the agency that already has this name. */
export type Saved = FormState & { partner?: PartnerDetail };

async function send(path: string, method: string, body?: unknown): Promise<Saved> {
  await assertSiteAdmin();
  let partner: PartnerDetail;
  try {
    partner = await crmFetch<PartnerDetail>(`/partners${path}`, { method, body });
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    const id = e.body?.duplicate_id;
    return { error: e.status === 404 ? "Cet élément n'existe plus. Rechargez la page." : sentence(e), duplicateId: typeof id === "number" ? id : undefined };
  }
  revalidatePath("/admin/crm", "layout");
  return { ok: true, partner };
}

export type ContactValues = Omit<PartnerContact, "id">;
export type PartnerValues = { name: string; country: string | null; roles: PartnerRole[]; conditions: string | null; notes?: string | null; contact?: Pick<ContactValues, "name" | "phone" | "email"> | Record<string, null> };

export async function savePartner(id: number | null, values: PartnerValues): Promise<Saved> {
  return send(id ? `/${id}` : "", id ? "PUT" : "POST", values);
}

export async function saveContact(partnerId: number, id: number | null, values: ContactValues): Promise<Saved> {
  return send(`/${partnerId}/contacts${id ? `/${id}` : ""}`, id ? "PUT" : "POST", values);
}

export async function removeContact(partnerId: number, id: number): Promise<Saved> {
  return send(`/${partnerId}/contacts/${id}`, "DELETE");
}

/** `kept`: the agencies that stay because a trip is linked to them. */
export async function bulkPartners(ids: number[], action: "archive" | "restore" | "delete"): Promise<{ done: number; kept: string[]; error?: never } | { error: string }> {
  await assertSiteAdmin();
  try {
    const res = await crmFetch<{ done: number; kept: string[] }>("/partners/bulk", { method: "POST", body: { ids, action } });
    revalidatePath("/admin/crm", "layout");
    return res;
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: sentence(e) };
  }
}

export type Option = { value: number; label: string; hint?: string; role?: PartnerRole };

/** The agencies a trip can be linked to. */
export async function partnerOptions(): Promise<Option[]> {
  await assertSiteAdmin();
  const { data } = await crmFetch<{ data: PartnerRow[] }>("/partners");
  return data.filter((p) => !p.archived).map((p) => ({ value: p.id, label: p.name, hint: p.country ?? undefined, role: p.roles[0] }));
}

/** The trips under way that are not linked to this agency yet. */
export async function tripOptions(partnerId: number): Promise<Option[]> {
  await assertSiteAdmin();
  const { data } = await crmFetch<{ data: { id: number; reference: string; client: string; destination: string | null }[] }>(`/partners/${partnerId}/linkable`);
  return data.map((t) => ({ value: t.id, label: `${t.client}, ${t.destination ?? "voyage"}`, hint: t.reference }));
}

export type LinkValues = { role: PartnerRole; reference: string | null };

export async function linkPartner(tripId: number, partnerId: number, values: LinkValues): Promise<TripResult> {
  await assertSiteAdmin();
  return change(`${tripId}/partners/${partnerId}`, "PUT", values);
}

/** An agency that is not in the list yet: created and linked together. */
export async function linkNewPartner(tripId: number, values: LinkValues & { name: string; country: string | null }): Promise<TripResult> {
  await assertSiteAdmin();
  return change(`${tripId}/partners`, "POST", values);
}

export async function unlinkPartner(tripId: number, partnerId: number): Promise<TripResult> {
  await assertSiteAdmin();
  return change(`${tripId}/partners/${partnerId}`, "DELETE");
}
