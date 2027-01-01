"use client";

import { useEffect, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import type { PastImport, Undoing } from "@/lib/import/types";
import { count } from "@/lib/trip";
import { previewUndo, undoImport } from "@/app/admin/(crm)/crm/importer/actions";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/admin/ui/alert-dialog";
import { Button } from "@/components/admin/ui/button";
import { listNames } from "../selection";

const FAILED = "Le CRM n'a pas répondu. Réessayez.";

/** Says what goes and who stays before an import is taken back. */
export function CancelImport({ item, onClose, onDone }: { item: PastImport; onClose: () => void; onDone: () => void }) {
  const [gone, setGone] = useState<Undoing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let here = true;
    previewUndo(item.id).then((r) => here && (r.gone ? setGone(r.gone) : setError(r.error)), () => here && setError(FAILED));
    return () => { here = false; };
  }, [item.id]);

  const cancel = () => start(async () => {
    try {
      const res = await undoImport(item.id);
      if (!res.gone) return setError(res.error);
      toast.success("Import annulé.", { id: "import" });
      onDone();
    } catch (e) {
      unstable_rethrow(e);
      setError(FAILED);
    }
  });

  const parts = gone && [gone.trips && count(gone.trips, "voyage"), gone.contacts && count(gone.contacts, "client")].filter(Boolean);
  return (
    <AlertDialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <AlertDialogContent>
        <AlertDialogTitle>Annuler cet import ?</AlertDialogTitle>
        <AlertDialogDescription render={<div />} className="space-y-2" aria-busy={!gone && !error}>
          <p className="break-words">{item.file_name}</p>
          {!gone && !error && <p>Calcul de ce qui sera retiré…</p>}
          {parts && <p>{parts.length ? `${parts.join(" et ")} ${gone.trips + gone.contacts > 1 ? "seront retirés" : "sera retiré"} du CRM.` : "Il n'y a plus rien à retirer."}</p>}
          {gone && gone.kept.length > 0 && (
            <p className="rounded-lg bg-sunken px-3 py-2 text-foreground">
              {listNames(gone.kept)} {gone.kept.length > 1 ? "restent dans le CRM, avec leurs voyages" : "reste dans le CRM, avec ses voyages"} : l&apos;équipe s&apos;en est servie depuis.
            </p>
          )}
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </AlertDialogDescription>
        <div className="flex flex-wrap justify-end gap-2 max-lg:[&_button]:min-h-11">
          <AlertDialogCancel size="sm" disabled={pending}>Garder l&apos;import</AlertDialogCancel>
          <Button size="sm" variant="destructive" disabled={!gone || pending || gone.trips + gone.contacts === 0} onClick={cancel}>{pending ? "Annulation…" : "Annuler l'import"}</Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
