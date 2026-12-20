"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { bulkContacts, type BulkAction } from "@/app/admin/(crm)/crm/actions";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/admin/ui/alert-dialog";
import { Button } from "@/components/admin/ui/button";
import { Checkbox } from "@/components/admin/ui/checkbox";

const fiches = (n: number) => `${n} fiche${n > 1 ? "s" : ""}`;

/** Runs a bulk action and says what happened, including the records that had to be kept. */
export function useBulk(onDone?: (action: BulkAction) => void) {
  const [pending, start] = useTransition();
  const run = (ids: number[], action: BulkAction, days?: number) =>
    start(async () => {
      const res = await bulkContacts(ids, action, days);
      if (res.error !== undefined) {
        toast.error(res.error);
        return;
      }
      const done = {
        follow_up: `Relance reportée : ${fiches(res.done)}`,
        archive: `${fiches(res.done)} archivée${res.done > 1 ? "s" : ""}`,
        restore: `${fiches(res.done)} restaurée${res.done > 1 ? "s" : ""}`,
        delete: `${fiches(res.done)} supprimée${res.done > 1 ? "s" : ""} définitivement`,
      }[action];
      if (res.done > 0) toast.success(done, action === "archive" ? { action: { label: "Annuler", onClick: () => run(ids, "restore") } } : undefined);
      else if (res.kept.length === 0) toast.info("Aucune fiche concernée.");
      if (res.kept.length > 0) toast.warning(`Conservé car un devis ou un dossier existe : ${res.kept.join(", ")}`, { duration: 10000 });
      onDone?.(action);
    });
  return { run, pending };
}

/**
 * The one confirmation before records leave the list. Archiving is the default; permanent deletion
 * is a deliberate tick, or the only choice for records already archived.
 */
export function DeleteDialog({ open, onOpenChange, names, archived = false, onConfirm }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  names: string[];
  archived?: boolean;
  onConfirm: (action: "archive" | "delete") => void;
}) {
  const [forever, setForever] = useState(false);
  const permanent = archived || forever;
  const close = (next: boolean) => {
    if (!next) setForever(false);
    onOpenChange(next);
  };
  const who = names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} et ${names.length - 3} autres`;

  return (
    <AlertDialog open={open} onOpenChange={close}>
      <AlertDialogContent>
        <AlertDialogTitle>{permanent ? "Supprimer définitivement" : "Supprimer"} {fiches(names.length)} ?</AlertDialogTitle>
        <AlertDialogDescription>
          <strong className="text-foreground">{who}</strong>
          {permanent
            ? " : coordonnées, demandes, notes et messages du site sont effacés. Impossible à annuler. Une fiche avec devis ou dossier est conservée."
            : " : retiré des listes avec ses demandes. Restaurable depuis « Archivés »."}
        </AlertDialogDescription>
        {!archived && (
          <label className="flex items-center gap-2.5 text-sm">
            <Checkbox checked={forever} onCheckedChange={(v) => setForever(v === true)} />
            Supprimer définitivement
          </label>
        )}
        <div className="flex justify-end gap-2">
          <AlertDialogCancel size="sm">Annuler</AlertDialogCancel>
          <Button size="sm" variant="destructive" onClick={() => { close(false); onConfirm(permanent ? "delete" : "archive"); }}>
            {permanent ? "Supprimer définitivement" : "Supprimer"}
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
