"use client";

import { useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import type { Product } from "@/lib/crm-types";
import { bulkProducts } from "@/app/admin/(crm)/crm/produits/actions";

/** Deleting is immediate and can be undone: quotes keep their own copy, nothing else depends on a product. */
export function useDeleteProducts(done?: () => void) {
  const [pending, start] = useTransition();
  const work = (list: Pick<Product, "id" | "name">[], action: "delete" | "restore") =>
    start(async () => {
      try {
        const res = await bulkProducts(list.map((p) => p.id), action);
        if (res.error !== undefined) return void toast.error(res.error);
        if (res.kept.length) toast.warning(`Ce nom existe de nouveau, donc non remise : ${res.kept.join(", ")}`, { duration: 10000 });
        const who = res.done === 1 && list.length === 1 ? `« ${list[0].name} »` : `${res.done} prestation${res.done > 1 ? "s" : ""}`;
        const s = res.done > 1 ? "s" : "";
        if (action === "restore") {
          if (res.done) toast.success(`${who} : de nouveau dans les produits.`);
          return;
        }
        toast.success(`${who} : supprimée${s}.`, { duration: 8000, action: { label: "Défaire", onClick: () => work(list, "restore") } });
        done?.();
      } catch (e) {
        unstable_rethrow(e);
        toast.error("Le CRM n'a pas répondu. Rien n'a été confirmé : réessayez.");
      }
    });
  return { remove: (list: Pick<Product, "id" | "name">[]) => work(list, "delete"), pending };
}
