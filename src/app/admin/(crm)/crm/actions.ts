"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { inDays, type TravelRequest } from "@/lib/crm-types";

export type FormState = { ok?: boolean; error?: string; duplicate?: boolean; duplicateId?: number | null };

const str = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

/** Euros typed by a person ("2 500", "2500,50") to the integer cents the API stores. */
function cents(f: FormData, k: string): number | null {
  const v = str(f, k)?.replace(/\s/g, "").replace(",", ".");
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

const requestFields = (f: FormData) => ({
  destination: str(f, "destination"),
  travelers_count: Number(f.get("travelers_count")) || null,
  budget_cents: cents(f, "budget"),
  desired_start: str(f, "desired_start"),
  desired_end: str(f, "desired_end"),
  notes: str(f, "notes"),
});

function formError(e: unknown): FormState {
  if (!(e instanceof CrmApiError)) throw e;
  if (e.status === 409) return { error: e.message, duplicate: true, duplicateId: (e.body?.duplicate_id as number | null) ?? null };
  const errors = (e.body?.errors ?? {}) as Record<string, string[]>;
  return { error: Object.values(errors)[0]?.[0] ?? e.message };
}

const contactFields = (f: FormData) => ({
  civility: str(f, "civility"),
  first_name: str(f, "first_name"),
  last_name: str(f, "last_name"),
  email: str(f, "email"),
  phone: str(f, "phone"),
  ...(f.has("address") ? { address: str(f, "address") } : {}),
  whatsapp: f.get("same_whatsapp") === "1" ? str(f, "phone") : str(f, "whatsapp"),
  country: str(f, "country"),
  nationality: str(f, "nationality"),
  language: str(f, "language") ?? "fr",
});

export async function createContact(_: FormState, f: FormData): Promise<FormState> {
  let id: number;
  try {
    const source = str(f, "source");
    const created = await crmFetch<{ id: number }>("/contacts", {
      method: "POST",
      body: { ...contactFields(f), ...(source ? { source } : {}), force: f.get("force") === "1" },
    });
    id = created.id;
  } catch (e) {
    return formError(e);
  }
  if (f.get("with_request") === "1") {
    try {
      await crmFetch("/requests", {
        method: "POST",
        body: { contact_id: id, ...requestFields(f), next_follow_up_at: inDays(Number(f.get("follow_up")) || 1) },
      });
    } catch (e) {
      // The contact exists now: staying on the form would make a retry look like a duplicate.
      const reason = encodeURIComponent(`Fiche enregistrée, mais pas la demande : ${formError(e).error}`);
      redirect(`/admin/crm/prospects/${id}?erreur=${reason}`);
    }
  }
  redirect(`/admin/crm/prospects/${id}`);
}

export async function updateContact(id: number, _: FormState, f: FormData): Promise<FormState> {
  try {
    await crmFetch(`/contacts/${id}`, { method: "PATCH", body: contactFields(f) });
  } catch (e) {
    return formError(e);
  }
  revalidatePath(`/admin/crm/prospects/${id}`);
  return { ok: true };
}

const WAY = ["nouveau", "a_contacter", "en_discussion", "devis_envoye"];

export async function updateRequest(contactId: number, requestId: number, _: FormState, f: FormData): Promise<FormState> {
  try {
    await crmFetch(`/requests/${requestId}`, { method: "PATCH", body: requestFields(f) });
    // The CRM moves one step at a time; the form lets a person jump straight to where things stand.
    const [from, to] = [WAY.indexOf(String(f.get("stage_from"))), WAY.indexOf(String(f.get("stage")))];
    const steps = to < 0 || from < 0 || to === from ? [] : to > from ? WAY.slice(from + 1, to + 1) : [WAY[to]];
    for (const stage of steps) await crmFetch(`/requests/${requestId}/stage`, { method: "POST", body: { stage } });
  } catch (e) {
    return formError(e);
  }
  revalidatePath(`/admin/crm/prospects/${contactId}`);
  return { ok: true };
}

export type BulkAction = "follow_up" | "archive" | "restore" | "delete";
export type BulkResult = { done: number; kept: string[]; error?: never } | { error: string };

/** One action on one or many records. `days` is only read by "follow_up". */
export async function bulkContacts(ids: number[], action: BulkAction, days = 1): Promise<BulkResult> {
  try {
    const res = await crmFetch<{ done: number; kept: string[] }>("/contacts/bulk", {
      method: "POST",
      body: { ids, action, ...(action === "follow_up" ? { next_follow_up_at: inDays(days) } : {}) },
    });
    revalidatePath("/admin/crm", "layout");
    return res;
  } catch (e) {
    return { error: formError(e).error ?? "L'action n'a pas abouti." };
  }
}

export type Deletion = { requests: number; quotes: number; sent: number; files: number; kept: string[] };

/** What deleting these records for good would take with them. null: the CRM did not say. */
export async function deletionOf(ids: number[]): Promise<Deletion | null> {
  try {
    return await crmFetch<Deletion>("/contacts/deletion", { query: { ids: ids.join(",") } });
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return null;
  }
}

/** "Que s'est-il passé ?": what was said and when to call again, saved together. */
export async function logExchange(contactId: number, requestId: number | null, _: FormState, f: FormData): Promise<FormState> {
  const days = String(f.get("follow_up") ?? "");
  const date = str(f, "follow_up_date");
  const next = days === "date" ? date : days === "" || days === "none" ? null : inDays(Number(days));
  try {
    await crmFetch(`/contacts/${contactId}/exchanges`, {
      method: "POST",
      body: { outcome: str(f, "outcome"), body: str(f, "body"), request_id: requestId, next_follow_up_at: requestId ? next : null },
    });
  } catch (e) {
    return formError(e);
  }
  revalidatePath(`/admin/crm/prospects/${contactId}`);
  return { ok: true };
}

export async function createRequest(contactId: number, f: FormData): Promise<FormState> {
  try {
    await crmFetch("/requests", {
      method: "POST",
      body: { contact_id: contactId, ...requestFields(f), source: str(f, "source") },
    });
  } catch (e) {
    return formError(e);
  }
  revalidatePath(`/admin/crm/prospects/${contactId}`);
  return { ok: true };
}

/** A trip thought lost comes back: it is to be called again tomorrow. */
export async function reopenRequest(requestId: number): Promise<FormState> {
  try {
    for (const stage of ["nouveau", "a_contacter"]) await crmFetch(`/requests/${requestId}/stage`, { method: "POST", body: { stage } });
  } catch (e) {
    return formError(e);
  }
  return setFollowUp(requestId, 1);
}

/** Ticks a task off, or puts it back when "Fait" was a slip. */
export async function setTaskDone(id: number, done: boolean): Promise<FormState> {
  try {
    await crmFetch(`/tasks/${id}/${done ? "complete" : "reopen"}`, { method: "POST" });
  } catch (e) {
    return formError(e);
  }
  revalidatePath("/admin/crm");
  return { ok: true };
}

export async function addTask(f: FormData): Promise<FormState> {
  const title = str(f, "title");
  if (!title) return { error: "Écrivez ce qu'il y a à faire." };
  try {
    await crmFetch("/tasks", { method: "POST", body: { title, due_at: str(f, "due_at") } });
  } catch (e) {
    return formError(e);
  }
  revalidatePath("/admin/crm");
  return { ok: true };
}

/** The next follow-up of one request: in a number of days, or back at an exact date (undo). */
export async function setFollowUp(requestId: number, when: number | string): Promise<FormState> {
  try {
    await crmFetch(`/requests/${requestId}`, {
      method: "PATCH",
      body: { next_follow_up_at: typeof when === "number" ? inDays(when) : when },
    });
  } catch (e) {
    return formError(e);
  }
  revalidatePath("/admin/crm", "layout");
  return { ok: true };
}

/** Moves a card on the pipeline board and returns it as the CRM now holds it, with its next possible stages. */
export async function moveCard(
  requestId: number,
  stage: string,
  lostReason?: string,
): Promise<{ ok: true; request: TravelRequest } | { ok: false; error: string }> {
  let request: TravelRequest;
  try {
    request = await crmFetch<TravelRequest>(`/requests/${requestId}/stage`, { method: "POST", body: { stage, lost_reason: lostReason || null } });
  } catch (e) {
    return { ok: false, error: formError(e).error ?? "L'étape n'a pas changé." };
  }
  revalidatePath("/admin/crm", "layout");
  return { ok: true, request };
}

export async function changePassword(_: FormState, f: FormData): Promise<FormState> {
  // Passwords are sent exactly as typed: no trimming.
  const field = (k: string) => String(f.get(k) ?? "");
  try {
    await crmFetch("/me/password", {
      method: "PUT",
      body: { current_password: field("current_password"), password: field("password"), password_confirmation: field("password_confirmation") },
    });
  } catch (e) {
    if (e instanceof CrmApiError && e.status === 429) return { error: "Trop de tentatives. Réessayez dans quelques minutes." };
    return formError(e);
  }
  return { ok: true };
}
