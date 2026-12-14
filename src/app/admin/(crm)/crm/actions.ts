"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";

export type FormState = { error?: string; duplicate?: boolean; duplicateId?: number | null };

const str = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

export async function createContact(_: FormState, f: FormData): Promise<FormState> {
  let id: number;
  try {
    const body = {
      civility: str(f, "civility"),
      first_name: str(f, "first_name"),
      last_name: str(f, "last_name"),
      email: str(f, "email"),
      phone: str(f, "phone"),
      country: str(f, "country"),
      language: str(f, "language") ?? "fr",
      force: f.get("force") === "1",
    };
    const created = await crmFetch<{ id: number }>("/contacts", { method: "POST", body });
    id = created.id;
    if (f.get("with_request") === "1") {
      await crmFetch("/requests", { method: "POST", body: { contact_id: id, destination: str(f, "destination") } });
    }
  } catch (e) {
    if (e instanceof CrmApiError) {
      if (e.status === 409) return { error: e.message, duplicate: true, duplicateId: (e.body?.duplicate_id as number | null) ?? null };
      if (e.status === 422) {
        const errors = (e.body?.errors ?? {}) as Record<string, string[]>;
        return { error: Object.values(errors)[0]?.[0] ?? e.message };
      }
      return { error: e.message };
    }
    throw e;
  }
  redirect(`/admin/crm/prospects/${id}`);
}

export async function createRequest(contactId: number, f: FormData) {
  await crmFetch("/requests", {
    method: "POST",
    body: { contact_id: contactId, destination: str(f, "destination"), travelers_count: Number(f.get("travelers_count")) || null },
  });
  revalidatePath(`/admin/crm/prospects/${contactId}`);
}

export async function changeStage(contactId: number, requestId: number, f: FormData): Promise<void> {
  const stage = String(f.get("stage") ?? "");
  const lost_reason = str(f, "lost_reason");
  try {
    await crmFetch(`/requests/${requestId}/stage`, { method: "POST", body: { stage, lost_reason } });
  } catch (e) {
    if (e instanceof CrmApiError && e.status === 422) {
      redirect(`/admin/crm/prospects/${contactId}?erreur=${encodeURIComponent(e.message)}`);
    }
    throw e;
  }
  revalidatePath(`/admin/crm/prospects/${contactId}`);
  redirect(`/admin/crm/prospects/${contactId}`);
}

export async function setFollowUp(contactId: number, requestId: number, f: FormData): Promise<void> {
  const when = str(f, "next_follow_up_at");
  if (!when) return;
  await crmFetch(`/requests/${requestId}`, { method: "PATCH", body: { next_follow_up_at: when } });
  revalidatePath(`/admin/crm/prospects/${contactId}`);
}

export async function completeTask(id: number): Promise<void> {
  await crmFetch(`/tasks/${id}/complete`, { method: "POST" });
  revalidatePath("/admin/crm");
}

export async function addTask(f: FormData): Promise<void> {
  const title = str(f, "title");
  if (!title) return;
  await crmFetch("/tasks", { method: "POST", body: { title, due_at: str(f, "due_at") } });
  revalidatePath("/admin/crm");
}

/** Drag-and-drop move on the pipeline board. Returns an error message instead of redirecting. */
export async function moveCard(requestId: number, stage: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await crmFetch(`/requests/${requestId}/stage`, { method: "POST", body: { stage } });
  } catch (e) {
    if (e instanceof CrmApiError && (e.status === 422 || e.status === 403)) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath("/admin/crm/pipeline");
  revalidatePath("/admin/crm");
  return { ok: true };
}
