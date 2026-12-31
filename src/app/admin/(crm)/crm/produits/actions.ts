"use server";

import { revalidatePath } from "next/cache";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { assertSiteAdmin } from "@/lib/crm-admin";
import type { Product } from "@/lib/crm-types";
import type { FormState } from "../actions";
import { sentence } from "../dossiers/change";

export type SavedProduct = FormState & { product?: Product };

export async function saveProduct(id: number | null, values: Omit<Product, "id">): Promise<SavedProduct> {
  await assertSiteAdmin();
  let product: Product;
  try {
    product = await crmFetch<Product>(`/products${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", body: values });
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.status === 404 ? "Cette prestation n'existe plus. Rechargez la page." : sentence(e), duplicate: e.status === 409 };
  }
  revalidatePath("/admin/crm", "layout");
  return { ok: true, product };
}

/** `kept`: those that cannot come back because their name was taken since. */
export async function bulkProducts(ids: number[], action: "delete" | "restore"): Promise<{ done: number; kept: string[]; error?: never } | { error: string }> {
  await assertSiteAdmin();
  try {
    const res = await crmFetch<{ done: number; kept: string[] }>("/products/bulk", { method: "POST", body: { ids, action } });
    revalidatePath("/admin/crm", "layout");
    return res;
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: sentence(e) };
  }
}
