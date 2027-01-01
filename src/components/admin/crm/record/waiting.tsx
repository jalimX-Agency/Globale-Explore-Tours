"use client";

import { useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import type { ContactDetail } from "@/lib/crm-types";
import { fullDay } from "@/lib/personal-data";
import { dropErasure } from "@/app/admin/(crm)/crm/personal-data-actions";
import { Button } from "@/components/admin/ui/button";

/** Someone asked to be erased and a trip came first: the record says so until it is done. */
export function Waiting({ contactId, erasure: e, onErase }: { contactId: number; erasure: NonNullable<ContactDetail["erasure"]>; onErase: () => void }) {
  const [pending, run] = useTransition();
  const drop = () => run(async () => {
    try {
      const res = await dropErasure(contactId);
      if (res.error) toast.error(res.error);
      else toast.success("Demande d'effacement retirée.");
    } catch (err) {
      unstable_rethrow(err);
      toast.error("Le CRM n'a pas répondu. Réessayez.");
    }
  });
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-[var(--color-status-warning-soft)] px-4 py-3 text-sm text-[var(--color-status-warning-text)]">
      <p><strong className="font-semibold">Effacement demandé le {fullDay(e.asked_at, "short")}.</strong> {e.possible ? "C'est possible maintenant." : `Pas encore possible${e.remind_on ? ` : rappel le ${fullDay(e.remind_on, "short")}` : ""}.`}</p>
      <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
        <Button variant="ghost" size="sm" className="max-lg:h-11" disabled={pending} onClick={drop}>Retirer la demande</Button>
        {e.possible && <Button variant="outline" size="sm" className="max-lg:h-11" disabled={pending} onClick={onErase}>Effacer</Button>}
      </div>
    </div>
  );
}
