"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import type { Person, TripRow } from "@/lib/crm-types";
import { count, tripDates } from "@/lib/trip";
import { bulkTrips } from "@/app/admin/(crm)/crm/dossiers/actions";
import { useListParams } from "@/components/admin/list-params";
import { Button } from "@/components/admin/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/admin/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ConfirmDelete, listNames, SelectAll, SelectionBar, SelectRow, useSelection } from "../selection";
import { TodoLine, TripChip } from "./trip-block";
import { useTripBulk } from "./use-assign";

/** Keeps the place in the list for the way back from a file, also when the list is empty. */
export function RememberList() {
  useListParams();
  return null;
}

export function AssignMenu({ people, disabled, onPick }: { people: Person[]; disabled: boolean; onPick: (to: Person) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={disabled} render={<Button size="sm" variant="outline" />}>Confier à</DropdownMenuTrigger>
      <DropdownMenuContent side="top" className="w-52">
        {people.map((p) => <DropdownMenuItem key={p.id} onClick={() => onPick(p)}>{p.name}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TripTable({ rows, people, isAdmin }: { rows: TripRow[]; people: Person[]; isAdmin: boolean }) {
  const selection = useSelection(rows);
  const [deleting, setDeleting] = useState<TripRow[] | null>(null);
  const { pending, act, assign } = useTripBulk(selection);
  // Both actions belong to administrators: without them, a box to tick would do nothing.
  const GRID = cn(
    "grid items-center gap-x-3 gap-y-1 px-3",
    isAdmin
      ? "grid-cols-[auto_minmax(0,1fr)_auto] @3xl:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.2fr)_5.5rem_minmax(0,1.3fr)_6.5rem]"
      : "grid-cols-[minmax(0,1fr)_auto] @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_5.5rem_minmax(0,1.3fr)_6.5rem]",
  );
  const under = cn("@3xl:col-auto", isAdmin ? "col-span-2 col-start-2" : "col-span-2");

  const remove = (ids: number[]) => act(() => bulkTrips(ids, { action: "delete" }), (res) => {
    if (res.done) toast.success(count(res.done, "dossier supprimé", "dossiers supprimés"));
    if (res.kept.length) toast.warning(`Un paiement est noté, donc conservé : ${res.kept.join(", ")}`, { duration: 10000 });
  });

  return (
    <>
      <div data-tour="liste" className="@container overflow-hidden rounded-xl border border-line bg-card">
        <div className={cn(GRID, "bg-sunken py-2.5")}>
          {isAdmin && <SelectAll selection={selection} />}
          <span className="eyebrow">Client</span>
          <span className="eyebrow hidden @3xl:block">Voyage</span>
          <span className="eyebrow hidden @3xl:block">Voyageurs</span>
          <span className="eyebrow hidden @3xl:block">À faire</span>
          <span className="eyebrow text-right @3xl:text-left">État</span>
        </div>
        <ul>
          {rows.map((t) => (
            <li key={t.id} className={cn(GRID, "relative border-t border-line py-3", selection.has(t.id) ? "bg-sunken" : "hover:bg-sunken/60")}>
              {isAdmin && <SelectRow selection={selection} id={t.id} name={`${t.contact_name}, ${t.reference}`} />}
              <span className="min-w-0">
                <Link href={`/admin/crm/dossiers/${t.id}`} className="block truncate font-medium after:absolute after:inset-0">{t.contact_name}</Link>
                <span className="block truncate text-xs text-muted-foreground tabular-nums @max-3xl:hidden">{t.reference}</span>
              </span>
              <span className="justify-self-end @3xl:order-last @3xl:justify-self-start"><TripChip status={t.status} /></span>
              <span className={cn("min-w-0 text-sm", under)}>
                <span className="block truncate">{t.destination ?? "Destination à préciser"}</span>
                <span className="block truncate text-[13px] text-muted-foreground tabular-nums">{tripDates(t)}</span>
              </span>
              <span className="text-sm tabular-nums @max-3xl:hidden">{t.travelers_done} sur {t.travelers_count}</span>
              <TodoLine trip={t} className={cn("text-sm", under)} />
            </li>
          ))}
        </ul>
      </div>

      <SelectionBar selection={selection}>
        <AssignMenu people={people} disabled={pending} onPick={assign} />
        <Button size="sm" variant="destructive" disabled={pending} onClick={() => setDeleting(selection.chosen)}>
          <Trash2 className="size-3.5" aria-hidden />
          Supprimer
        </Button>
      </SelectionBar>

      {deleting && <DeleteTrips rows={deleting} onClose={() => setDeleting(null)} onConfirm={(ids) => { setDeleting(null); remove(ids); }} />}
    </>
  );
}

/** Says which of the ticked files can go: one with a payment is part of the accounts, and is cancelled instead. */
function DeleteTrips({ rows, onClose, onConfirm }: { rows: TripRow[]; onClose: () => void; onConfirm: (ids: number[]) => void }) {
  const free = rows.filter((t) => t.paid_cents === 0);
  const paid = rows.filter((t) => t.paid_cents > 0);
  const names = (list: TripRow[]) => <strong className="text-foreground">{listNames(list.map((t) => t.contact_name))}</strong>;
  const quoted = free.some((t) => t.quote_id !== null);
  return (
    <ConfirmDelete
      title={free.length ? `Supprimer ${count(free.length, "dossier")} ?` : "Rien à supprimer ici"}
      onClose={onClose}
      onConfirm={free.length ? () => onConfirm(free.map((t) => t.id)) : undefined}
    >
      {free.length > 0 && (
        <p>{names(free)} : effacé{free.length > 1 ? "s" : ""} définitivement, avec les voyageurs. {quoted ? "Le devis redevient « Envoyé » et la demande est rouverte. " : ""}La fiche du client reste.</p>
      )}
      {paid.length > 0 && (
        <p>{names(paid)} : un paiement est noté, conservé{paid.length > 1 ? "s" : ""}. Annulez plutôt le voyage depuis son dossier.</p>
      )}
    </ConfirmDelete>
  );
}
