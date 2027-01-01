"use server";

import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";
import type { FilterOptions, FilterQuery, Preferences, Tag } from "@/lib/crm-types";

/** `field`: the error belongs under that field, not at the foot of the window. */
export type WorkResult = { ok?: boolean; error?: string; field?: string };

/** Tags, preferences, saved filters and tasks all change the same pages. */
async function change(path: string, method: string, body?: unknown): Promise<WorkResult> {
  try {
    await crmFetch(path, { method, body });
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    const [first] = Object.entries((e.body?.errors ?? {}) as Record<string, string[]>);
    return first ? { field: first[0].split(".")[0], error: first[1][0] } : { error: e.message };
  }
  revalidatePath("/admin/crm", "layout");
  return { ok: true };
}

export async function listTags(): Promise<Tag[]> {
  return (await crmFetch<{ data: Tag[] }>("/tags")).data;
}

/** One client: these tags and no others. Several: these are added to what each already has. */
export async function saveTags(ids: number[], tags: string[]): Promise<WorkResult> {
  return ids.length === 1 ? change(`/contacts/${ids[0]}/tags`, "PUT", { tags }) : change("/contacts/bulk", "POST", { ids, action: "tag", tags });
}

/** Everywhere at once. `to: null` takes the tag off every record. */
export async function changeTags(changes: { from: string; to: string | null }[]): Promise<WorkResult> {
  return change("/tags", "PUT", { changes });
}

export async function savePreferences(contactId: number, preferences: Preferences): Promise<WorkResult> {
  return change(`/contacts/${contactId}/preferences`, "PUT", preferences);
}

export async function filterOptions(): Promise<FilterOptions> {
  return crmFetch("/contacts/filters");
}

/** A new saved filter, or the one named by `id`; without `query` only its name changes. */
export async function saveFilter(id: number | null, name: string, query?: FilterQuery): Promise<WorkResult & { id?: number }> {
  try {
    const f = await crmFetch<{ id: number }>(id ? `/saved-filters/${id}` : "/saved-filters", { method: id ? "PUT" : "POST", body: { name, ...(query ? { query } : {}) } });
    revalidatePath("/admin/crm/prospects");
    return { ok: true, id: f.id };
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    const errors = (e.body?.errors ?? {}) as Record<string, string[]>;
    return errors.name ? { field: "name", error: errors.name[0] } : { error: e.message };
  }
}

export async function deleteFilter(id: number): Promise<WorkResult> {
  return change(`/saved-filters/${id}`, "DELETE");
}

export type TaskInput = { title: string; due_at: string | null; owner_id?: number; contact_id: number | null };

export async function saveTask(id: number | null, task: TaskInput): Promise<WorkResult> {
  return change(id ? `/tasks/${id}` : "/tasks", id ? "PUT" : "POST", task);
}

export async function deleteTask(id: number): Promise<WorkResult> {
  return change(`/tasks/${id}`, "DELETE");
}
