"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { euros, type QuoteRow } from "@/lib/crm-types";
import { bulkQuotes } from "@/app/admin/(crm)/crm/devis/actions";
import { Chip } from "@/components/admin/ds/chip";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/admin/ui/alert-dialog";
import { Button } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";
import { PostponeMenu, SelectAll, SelectionBar, SelectRow, useSelection } from "../selection";
import { QuoteChip } from "./quote-parts";

type Row = QuoteRow & { detail: string };

const s = (n: number) => (n > 1 ? "s" : "");

// One grid for the header and every row: stacked in a narrow space, columns when there is room.
const GRID = "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 @3xl:grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_12rem_7rem_8rem]";

export function QuoteTable({ rows, isAdmin }: { rows: Row[]; isAdmin: boolean }) {
  const selection = useSelection(rows);
  const [deleting, setDeleting] = useState<Row[] | null>(null);
  const [pending, start] = useTransition();

  const run = (ids: number[], action: "follow_up" | "delete", days?: number) =>
    start(async () => {
      const res = await bulkQuotes(ids, action, days);
      if (res.error !== undefined) return void toast.error(res.error);
      if (action === "delete") {
        if (res.done) toast.success(`${res.done} brouillon${s(res.done)} supprimé${s(res.done)}`);
        if (res.kept.length) toast.warning(`Déjà parti chez le client, donc conservé : ${res.kept.join(", ")}`, { duration: 10000 });
      } else {
        if (res.done) toast.success(`Relance reportée : ${res.done} devis`);
        else toast.info("Ces voyages sont fermés : rien à relancer.");
        if (res.kept.length) toast.warning(`Reste à relancer, il expire bientôt : ${res.kept.join(", ")}`, { duration: 10000 });
      }
      selection.clear();
    });

  return (
    <>
      <div className="@container overflow-hidden rounded-xl border border-line bg-card">
        <div className={cn(GRID, "bg-sunken py-2.5")}>
          <SelectAll selection={selection} />
          <span className="eyebrow">Client</span>
          <span className="eyebrow hidden @3xl:block">Destination</span>
          <span className="eyebrow hidden @3xl:block">Référence</span>
          <span className="eyebrow hidden @3xl:block">Statut</span>
          <span className="eyebrow text-right">Montant</span>
        </div>
        <ul>
          {rows.map((q) => (
            <li key={q.id} className={cn(GRID, "relative border-t border-line py-3", selection.has(q.id) ? "bg-sunken" : "hover:bg-sunken/60")}>
              <SelectRow selection={selection} id={q.id} name={`${q.contact_name}, ${q.reference}`} />
              <Link href={`/admin/crm/devis/${q.id}`} className="truncate font-medium after:absolute after:inset-0">{q.contact_name}</Link>
              <span className="col-start-2 truncate text-sm max-@3xl:text-[13px] max-@3xl:text-muted-foreground @3xl:col-start-auto">{q.destination ?? "Destination à préciser"}</span>
              <span className="col-start-2 min-w-0 text-[13px] tabular-nums @3xl:col-start-auto">
                {q.reference}{q.version > 1 ? ` · V${q.version}` : ""}
                <span className="block text-xs text-muted-foreground">{q.detail}</span>
              </span>
              <span className="col-start-3 row-start-2 justify-self-end @3xl:col-start-auto @3xl:row-auto @3xl:justify-self-start">
                {q.to_follow_up ? <Chip tone="warn">À relancer</Chip> : <QuoteChip status={q.status} />}
              </span>
              <span className="col-start-3 row-start-1 text-right font-semibold tabular-nums @3xl:col-start-auto @3xl:row-auto">
                {q.status === "brouillon" && q.total_cents === 0 ? <span className="text-sm font-normal text-muted-foreground">Prix à saisir</span> : euros(q.total_cents)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <SelectionBar selection={selection}>
        <PostponeMenu disabled={pending} onPick={(days) => run(selection.ids, "follow_up", days)} />
        {isAdmin && (
          <Button size="sm" variant="destructive" disabled={pending} onClick={() => setDeleting(selection.chosen)}>
            <Trash2 className="size-3.5" aria-hidden />
            Supprimer
          </Button>
        )}
      </SelectionBar>

      {deleting && <DeleteQuotes rows={deleting} onClose={() => setDeleting(null)} onConfirm={(ids) => { setDeleting(null); run(ids, "delete"); }} />}
    </>
  );
}

/** Says which of the ticked quotes can go: a sent one belongs to the client's history and only leaves with the client. */
function DeleteQuotes({ rows, onClose, onConfirm }: { rows: Row[]; onClose: () => void; onConfirm: (ids: number[]) => void }) {
  const drafts = rows.filter((q) => q.status === "brouillon");
  const sent = rows.filter((q) => q.status !== "brouillon");
  const names = (list: Row[]) => list.slice(0, 3).map((q) => q.contact_name).join(", ") + (list.length > 3 ? ` et ${list.length - 3} autre${s(list.length - 3)}` : "");
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogTitle>{drafts.length ? `Supprimer ${drafts.length} brouillon${s(drafts.length)} ?` : "Rien à supprimer ici"}</AlertDialogTitle>
        <AlertDialogDescription render={<div />} className="space-y-2">
          {drafts.length > 0 && (
            <p><strong className="text-foreground">{names(drafts)}</strong> : effacé{s(drafts.length)} définitivement. Un voyage ajouté seulement pour son devis part avec lui ; les fiches des clients restent.</p>
          )}
          {sent.length > 0 && (
            <p><strong className="text-foreground">{names(sent)}</strong> : déjà parti{s(sent.length)} chez le client, conservé{s(sent.length)}. Pour tout effacer, supprimez la fiche du client.</p>
          )}
        </AlertDialogDescription>
        <div className="flex justify-end gap-2 max-lg:[&_button]:min-h-11">
          <AlertDialogCancel size="sm">{drafts.length ? "Annuler" : "Fermer"}</AlertDialogCancel>
          {drafts.length > 0 && <Button size="sm" variant="destructive" onClick={() => onConfirm(drafts.map((q) => q.id))}>Supprimer</Button>}
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
