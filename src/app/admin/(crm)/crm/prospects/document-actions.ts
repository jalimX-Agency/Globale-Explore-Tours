"use server";

import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";
import type { DocumentType } from "@/lib/crm-types";
import { sentence } from "../dossiers/change";

export type Saved = { ok?: boolean; error?: string; ids?: number[] };
export type Move = { id: number; trip_file_id: number | null; traveler_id: number | null };

async function change(path: string, method: string, body: unknown): Promise<Saved> {
  let ids: number[] | undefined;
  try {
    ids = (await crmFetch<{ document_ids?: number[] }>(`/contacts/${path}`, { method, body })).document_ids;
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.status === 404 ? "Ce document n'existe plus. Rechargez la page." : sentence(e) };
  }
  revalidatePath("/admin/crm", "layout");
  return { ok: true, ids };
}

/** Files the uploaded parts, on the record or straight into one of the client's trips. */
export async function addToRecord(contactId: number, files: { uid: string; size: number; name: string; type: DocumentType; traveler_id: number | null }[], trip: number | null): Promise<Saved> {
  return change(`${Number(contactId)}/documents`, "POST", { files, trip_file_id: trip });
}

export async function editRecordDocument(contactId: number, id: number, values: { name: string; type?: DocumentType; trip_file_id: number | null; traveler_id: number | null }): Promise<Saved> {
  return change(`${Number(contactId)}/documents/${Number(id)}`, "PATCH", values);
}

/** "Défaire" is the same call the other way round. */
export async function changeRecordDocuments(contactId: number, what: { delete?: number[]; restore?: number[]; move?: Move[] }): Promise<Saved> {
  return change(`${Number(contactId)}/documents/change`, "POST", what);
}
