"use client";

import { useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import { bulkPartners } from "@/app/admin/(crm)/crm/agences/actions";
import { ConfirmDelete, listNames } from "../selection";

export type Some = { id: number; name: string; trips: number; running: number };
type Action = "archive" | "restore" | "delete";

/** Archiving, restoring and deleting agencies, from the list or from a record. */
export function usePartners(done?: (action: Action) => void) {
  const [pending, start] = useTransition();
  const run = (list: Some[], action: Action, undoable = true) =>
    start(async () => {
      try {
        const res = await bulkPartners(list.map((p) => p.id), action);
        if (res.error !== undefined) return void toast.error(res.error);
        const changed = list.filter((p) => !res.kept.includes(p.name));
        const [who, s] = changed.length === 1 ? [changed[0].name, ""] : [`${res.done} agences`, "s"];
        if (res.kept.length) toast.warning(`Un dossier y est lié, donc conservée : ${res.kept.join(", ")}`, { duration: 10000 });
        if (res.done) toast.success(`${who} : ${{ archive: "archivée", restore: "de nouveau dans la liste", delete: "supprimée" }[action]}${action === "restore" ? "" : s}.`,
          undoable && action !== "delete" ? { action: { label: "Défaire", onClick: () => run(list, action === "archive" ? "restore" : "archive", false) } } : undefined);
        if (undoable) done?.(action);
      } catch (e) {
        unstable_rethrow(e);
        toast.error("Le CRM n'a pas répondu. Rien n'a été confirmé : réessayez.");
      }
    });
  return { run, pending };
}

/** Asked only when a trip under way still depends on them. */
export function ConfirmArchive({ list, onClose, onConfirm }: { list: Some[]; onClose: () => void; onConfirm: () => void }) {
  const one = list.length === 1;
  return (
    <ConfirmDelete title={one ? `Archiver ${list[0].name} ?` : `Archiver ${list.length} agences ?`} action="Archiver" harmless onClose={onClose} onConfirm={onConfirm}>
      <p>{listNames(list.filter((p) => p.running).map((p) => p.name))} : des voyages en cours y sont liés. Ils le restent, avec ses contacts.</p>
      <p>{one ? "Elle ne sera plus proposée" : "Elles ne seront plus proposées"} pour les nouveaux dossiers.</p>
    </ConfirmDelete>
  );
}

export function ConfirmErase({ list, onClose, onConfirm }: { list: Some[]; onClose: () => void; onConfirm: () => void }) {
  const [free, kept] = [list.filter((p) => !p.trips), list.filter((p) => p.trips)];
  return (
    <ConfirmDelete title={free.length === 1 ? `Supprimer ${free[0].name} ?` : `Supprimer ${free.length} agences ?`} onClose={onClose} onConfirm={onConfirm}>
      <p>La fiche, les contacts et les conditions sont effacés pour toujours.</p>
      {kept.length > 0 && <p>{listNames(kept.map((p) => p.name))} : des dossiers y sont liés, donc conservée{kept.length > 1 ? "s" : ""}. Archivez plutôt.</p>}
    </ConfirmDelete>
  );
}
