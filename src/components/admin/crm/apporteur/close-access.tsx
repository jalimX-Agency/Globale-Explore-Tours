"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { sumOf } from "@/lib/commission";
import type { ApporteurRow } from "@/lib/crm-types";
import { money } from "@/lib/trip";
import { setActive } from "@/app/admin/(crm)/crm/apporteurs/actions";
import { ConfirmDelete, listNames } from "../selection";

type Person = Pick<ApporteurRow, "id" | "name" | "due_cents" | "upcoming_cents">;

/** Closing or reopening an access, with its undo. */
export function useAccess(done?: () => void) {
  const [pending, start] = useTransition();
  const run = (people: { id: number; name: string }[], active: boolean, undoable = true) =>
    start(async () => {
      const who = people.length > 1 ? `${people.length} apporteurs` : people[0].name;
      try {
        const res = await setActive(people.map((p) => p.id), active);
        if (!res.ok) return void toast.error(res.error);
        toast.success(active ? `${who} : réactivé.` : `${who} : accès coupé.`, undoable ? { action: { label: "Défaire", onClick: () => run(people, !active, false) } } : undefined);
        done?.();
      } catch {
        toast.error("Le CRM n'a pas répondu. Rien n'a été confirmé : réessayez.");
      }
    });
  return { run, pending };
}

export function CloseAccess({ people, onClose, onConfirm }: { people: Person[]; onClose: () => void; onConfirm: () => void }) {
  const owed = sumOf(people.map((p) => ({ amount_cents: Math.max(0, p.due_cents) + p.upcoming_cents })));
  return (
    <ConfirmDelete title={people.length > 1 ? `Désactiver ${people.length} apporteurs ?` : `Désactiver ${people[0].name} ?`} action="Désactiver" onClose={onClose} onConfirm={onConfirm}>
      {people.length > 1 && <p className="font-medium text-foreground">{listNames(people.map((p) => p.name))}</p>}
      <ul className="list-disc space-y-1 pl-4">
        <li>L&apos;accès au CRM est coupé tout de suite.</li>
        <li>Les clients restent, avec leur historique.</li>
        <li>Les voyages déjà vendus gardent leur commission{owed > 0 && <> : <strong className="text-foreground">{money(owed)}</strong></>}.</li>
        <li>Les prochains voyages n&apos;en donnent plus.</li>
      </ul>
    </ConfirmDelete>
  );
}
