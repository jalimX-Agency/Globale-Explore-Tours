"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { bulkContacts, deletionOf, type BulkAction, type Deletion } from "@/app/admin/(crm)/crm/actions";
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
      if (res.kept.length > 0) toast.warning(`Conservé car un paiement est enregistré : ${res.kept.join(", ")}`, { duration: 10000 });
      onDone?.(action);
    });
  return { run, pending };
}

const count = (n: number, one: string, many = `${one}s`) => (n > 0 ? `${n} ${n > 1 ? many : one}` : null);

/** What goes with the records, read from the CRM just before confirming. */
function Consequences({ d }: { d: Deletion }) {
  const items = [
    "Coordonnées, notes et messages du site",
    count(d.requests, "demande ou voyage", "demandes ou voyages"),
    d.quotes > 0 && `${d.quotes} devis${d.sent === 0 ? "" : `${d.sent === d.quotes ? "" : `, dont ${d.sent}`} déjà envoyé${d.sent > 1 ? "s" : ""} au client`}`,
    count(d.files, "dossier de voyage", "dossiers de voyage"),
    !!d.documents && count(d.documents, "document sans voyage", "documents sans voyage"),
  ].filter(Boolean);
  return (
    <>
      <ul className="list-disc space-y-1 pl-5 text-foreground">{items.map((t) => <li key={String(t)}>{t}</li>)}</ul>
      {d.sent > 0 && <p>Le client garde son PDF. Vous n&apos;en aurez plus de copie ici.</p>}
      <p className="font-medium text-destructive">Impossible à annuler.</p>
    </>
  );
}

/**
 * The one confirmation before records leave the list. Archiving is the default; permanent deletion
 * is a deliberate tick, or the only choice for records already archived.
 */
export function DeleteDialog({ open, onOpenChange, people, archived = false, onConfirm }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  people: { id: number; name: string }[];
  archived?: boolean;
  onConfirm: (action: "archive" | "delete") => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        {/* Kept inside so that every opening starts again from the safe choice. */}
        <DeleteChoice people={people} archived={archived} onConfirm={(action) => { onOpenChange(false); onConfirm(action); }} />
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DeleteChoice({ people: given, archived, onConfirm }: { people: { id: number; name: string }[]; archived: boolean; onConfirm: (action: "archive" | "delete") => void }) {
  const [people] = useState(given); // the text stays put while the window closes
  const [forever, setForever] = useState(archived);
  const [impact, setImpact] = useState<Deletion | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!forever) return;
    let stale = false;
    deletionOf(people.map((p) => p.id)).catch(() => null).then((d) => { if (!stale) setImpact(d ?? "failed"); });
    return () => { stale = true; };
  }, [forever, people, attempt]);

  const known = impact !== null && impact !== "failed" ? impact : null;
  const kept = forever ? (known?.kept ?? []) : [];
  const going = people.length - kept.length;
  const names = people.map((p) => p.name).filter((n) => !kept.includes(n));
  const who = names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} et ${names.length - 3} autre${names.length > 4 ? "s" : ""}`;

  return (
    <>
      <AlertDialogTitle>
        {going === 0 ? "Suppression impossible" : `Supprimer ${forever ? "définitivement " : ""}${fiches(going)}\u00a0?`}
      </AlertDialogTitle>
      <AlertDialogDescription render={<div />} className="space-y-2">
        {going > 0 && <p><strong className="text-foreground">{who}</strong>{forever ? " et tout ce qui s'y rattache :" : ` : ${going > 1 ? "retirés des listes avec leurs demandes et leurs devis. Restaurables" : "retiré des listes avec ses demandes et ses devis. Restaurable"} depuis « Archivés ».`}</p>}
        {forever && !impact && <p role="status">Vérification de ce qui sera supprimé…</p>}
        {forever && impact === "failed" && (
          <p role="alert">Le CRM n&apos;a pas répondu. <Button variant="link" className="max-lg:h-11" onClick={() => { setImpact(null); setAttempt((n) => n + 1); }}>Réessayer</Button></p>
        )}
        {forever && known && going > 0 && <Consequences d={known} />}
        {kept.length > 0 && <p>{kept.join(", ")} : un paiement est enregistré, la fiche est conservée.</p>}
      </AlertDialogDescription>
      {!archived && (
        <label className="flex items-center gap-2.5 text-sm max-lg:min-h-11">
          <Checkbox checked={forever} onCheckedChange={(v) => setForever(v === true)} />
          Supprimer définitivement, avec demandes et devis
        </label>
      )}
      <div className="flex justify-end gap-2 max-lg:[&_button]:min-h-11">
        <AlertDialogCancel size="sm">Annuler</AlertDialogCancel>
        {going > 0 && (
          <Button size="sm" variant="destructive" disabled={forever && !known} onClick={() => onConfirm(forever ? "delete" : "archive")}>
            {forever ? "Tout supprimer" : "Supprimer"}
          </Button>
        )}
      </div>
    </>
  );
}
