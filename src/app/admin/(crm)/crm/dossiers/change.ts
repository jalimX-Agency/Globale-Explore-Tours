import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";
import type { TripDetail } from "@/lib/crm-types";

export type TripResult = { trip: TripDetail & { restore?: string; document_ids?: number[] }; error?: never } | { trip?: never; error: string };

export const sentence = (e: CrmApiError) => Object.values((e.body?.errors ?? {}) as Record<string, string[]>)[0]?.[0] ?? e.message;

/** Every change comes back with the whole file, its state worked out again by the CRM; a refusal comes back as a sentence. */
export async function change(path: string, method: string, body?: unknown): Promise<TripResult> {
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
