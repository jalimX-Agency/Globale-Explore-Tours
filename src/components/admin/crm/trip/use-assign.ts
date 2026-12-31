"use client";

import { useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import type { Person } from "@/lib/crm-types";
import { count } from "@/lib/trip";
import { bulkTrips } from "@/app/admin/(crm)/crm/dossiers/actions";
import { FAILED } from "./use-trip";

type Result = Awaited<ReturnType<typeof bulkTrips>>;

/** Actions on the ticked trip files, from any of their lists. */
export function useTripBulk(selection: { chosen: { id: number; owner: Person | null }[]; clear: () => void }) {
  const [pending, start] = useTransition();

  const act = (work: () => Promise<Result>, done: (res: { done: number; kept: string[] }) => void) =>
    start(async () => {
      try {
        const res = await work();
        if (res.error !== undefined) return void toast.error(res.error);
        done(res);
        selection.clear();
      } catch (e) {
        unstable_rethrow(e);
        toast.error(FAILED);
      }
    });

  function assign(to: Person) {
    const moved = selection.chosen.filter((t) => t.owner?.id !== to.id);
    if (!moved.length) {
      toast.info(`${to.name} suit déjà ${selection.chosen.length > 1 ? "ces dossiers" : "ce dossier"}.`);
      return selection.clear();
    }
    // Each file goes back to whoever had it; one that nobody followed cannot be handed back.
    const before = Map.groupBy(moved.filter((t) => t.owner), (t) => t.owner!.id);
    act(() => bulkTrips(moved.map((t) => t.id), { action: "assign", owner_id: to.id }), (res) =>
      toast.success(`${count(res.done, "dossier confié", "dossiers confiés")} à ${to.name}`, {
        duration: 8000,
        action: before.size > 0 ? {
          label: "Défaire",
          onClick: () => act(async () => {
            let last: Result = { done: 0, kept: [] };
            for (const [owner, list] of before) last = await bulkTrips(list.map((t) => t.id), { action: "assign", owner_id: owner });
            return last;
          }, () => toast.success("C'est défait.")),
        } : undefined,
      }));
  }

  return { pending, act, assign };
}
