"use server";

import type { DocumentType } from "@/lib/crm-types";
import { change, type TripResult } from "./change";

export type NewDocument = { uid: string; size: number; name: string; type: DocumentType; traveler_id: number | null };

/** Files the uploaded parts; `document_ids` says what they became. With `replaces`, the new file takes the place of that document. */
export async function saveDocuments(id: number, files: NewDocument[], replaces?: number): Promise<TripResult> {
  return change(`${id}/documents`, "POST", { files, replaces });
}

export async function updateDocument(id: number, documentId: number, values: { name?: string; type?: DocumentType; traveler_id?: number | null }): Promise<TripResult> {
  return change(`${id}/documents/${documentId}`, "PATCH", values);
}

/** Brings in what was waiting on the client's record, or gives it back. */
export async function moveFromRecord(id: number, what: { take: number; traveler_id: number | null } | { give_back: number }): Promise<TripResult> {
  return change(`${id}/documents/record`, "PUT", what);
}

/** Removes and puts back: "Défaire" is the same call the other way round. */
export async function changeDocuments(id: number, what: { delete?: number[]; restore?: number[] }): Promise<TripResult> {
  return change(`${id}/documents/change`, "POST", what);
}
