"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { crmFetch, CrmApiError } from "@/lib/crm";
import type { PaymentValues, TripDetail } from "@/lib/crm-types";

export type TripResult = { trip: TripDetail & { restore?: string }; error?: never } | { trip?: never; error: string };

const sentence = (e: CrmApiError) => Object.values((e.body?.errors ?? {}) as Record<string, string[]>)[0]?.[0] ?? e.message;

/** Every change comes back with the whole file, its state worked out again by the CRM; a refusal comes back as a sentence. */
async function change(path: string, method: string, body?: unknown): Promise<TripResult> {
  let trip: TripDetail;
  try {
    trip = await crmFetch<TripDetail>(`/trip-files/${path}`, { method, body });
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.status === 404 ? "Cet élément n'existe plus. Rechargez la page." : sentence(e) };
  }
  revalidatePath("/admin/crm", "layout");
  return { trip };
}

export type TripValues = { destination: string; departure_on: string; return_on: string; total_cents: number };

export type NewTripInput = TripValues & { travelers_count: number; request_id?: number | null } & (
  | { contact_id: number }
  | { first_name: string; last_name: string; email: string; phone: string; source: string }
);

/** A trip already sold without a quote here. A new client's record is created with it, or nothing is. */
export async function createTrip(input: NewTripInput): Promise<{ error: string; duplicate?: { id: number; name: string; archived: boolean } }> {
  let trip: TripDetail;
  try {
    trip = await crmFetch<TripDetail>("/trip-files", { method: "POST", body: input });
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    const id = e.body?.duplicate_id;
    return {
      error: sentence(e),
      duplicate: typeof id === "number" ? { id, name: String(e.body?.duplicate_name ?? "ce contact"), archived: e.body?.duplicate_archived === true } : undefined,
    };
  }
  revalidatePath("/admin/crm", "layout");
  redirect(`/admin/crm/dossiers/${trip.id}`);
}

export async function saveTrip(id: number, values: TripValues): Promise<TripResult> {
  return change(`${id}`, "PUT", values);
}

/** Without `paymentId`, a new payment. */
export async function savePayment(id: number, values: PaymentValues, paymentId?: number): Promise<TripResult> {
  return change(`${id}/payments${paymentId ? `/${paymentId}` : ""}`, paymentId ? "PUT" : "POST", values);
}

export async function deletePayment(id: number, paymentId: number): Promise<TripResult> {
  return change(`${id}/payments/${paymentId}`, "DELETE");
}

/** `restore`: what removing a traveler gave back, to undo it. */
export async function addTraveler(id: number, restore?: string): Promise<TripResult> {
  return change(`${id}/travelers`, "POST", { restore });
}

export type TravelerField = "first_name" | "last_name" | "birth_date" | "nationality" | "passport_number" | "passport_expires_on" | "special_needs";

export async function saveTraveler(id: number, travelerId: number, field: TravelerField, value: string | null): Promise<TripResult> {
  return change(`${id}/travelers/${travelerId}`, "PATCH", { [field]: value });
}

export async function removeTraveler(id: number, travelerId: number): Promise<TripResult> {
  return change(`${id}/travelers/${travelerId}`, "DELETE");
}

/** The CRM writes down who looked at the number, and when. */
export async function revealPassport(id: number, travelerId: number): Promise<{ number: string | null; error?: never } | { error: string }> {
  try {
    const res = await crmFetch<{ number: string | null }>(`/trip-files/${id}/travelers/${travelerId}/passport`, { method: "POST" });
    revalidatePath("/admin/crm", "layout");
    return res;
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.message };
  }
}

export async function cancelTrip(id: number, values: { by: "client" | "agence"; reason: string; refund_cents: number }): Promise<TripResult> {
  return change(`${id}/cancel`, "POST", values);
}

export async function resumeTrip(id: number): Promise<TripResult> {
  return change(`${id}/resume`, "POST");
}

export async function markRefund(id: number, done: boolean): Promise<TripResult> {
  return change(`${id}/refund`, "POST", { done });
}

/** One action on the ticked files. `kept`: the clients whose file has a payment, and so stays. */
export async function bulkTrips(ids: number[], action: { action: "assign"; owner_id: number } | { action: "delete" }): Promise<{ done: number; kept: string[]; error?: never } | { error: string }> {
  try {
    const res = await crmFetch<{ done: number; kept: string[] }>("/trip-files/bulk", { method: "POST", body: { ids, ...action } });
    revalidatePath("/admin/crm", "layout");
    return res;
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: sentence(e) };
  }
}
