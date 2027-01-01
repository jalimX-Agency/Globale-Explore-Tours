"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/admin/ui/alert-dialog";
import { Button } from "@/components/admin/ui/button";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/admin/ui/dropdown-menu";
import { cn } from "@/lib/utils";

// Ticking rows of a table and acting on them together. Every list of the admin uses these same parts.

type Id = number | string;

export function useSelection<T extends { id: Id }>(rows: T[]) {
  type Key = T["id"];
  const [selected, setSelected] = useState<Key[]>([]);
  // Only what is on screen can be acted on (a row may have left the list since it was ticked).
  const chosen = rows.filter((r) => selected.includes(r.id));
  return {
    chosen,
    ids: chosen.map((r): Key => r.id),
    has: (id: Key) => selected.includes(id),
    toggle: (id: Key, on: boolean) => setSelected((s) => (on ? [...s, id] : s.filter((x) => x !== id))),
    all: rows.length > 0 && chosen.length === rows.length,
    toggleAll: (on: boolean) => setSelected(on ? rows.map((r) => r.id) : []),
    clear: () => setSelected([]),
    /** The same ticks, seen from one page of the list: "all" is then that page. */
    page: (shown: T[]) => {
      const keys = shown.map((r): Key => r.id);
      const ticked = shown.filter((r) => selected.includes(r.id));
      return {
        chosen: ticked,
        all: shown.length > 0 && ticked.length === shown.length,
        toggleAll: (on: boolean) => setSelected((s) => [...s.filter((x) => !keys.includes(x)), ...(on ? keys : [])]),
      };
    },
  };
}

// Methods, so that a list keyed by numbers and one keyed by strings both fit.
type Selection = {
  chosen: unknown[];
  all: boolean;
  toggleAll(on: boolean): void;
};
type RowSelection = { has(id: Id): boolean; toggle(id: Id, on: boolean): void };

// The name's link covers the whole row: the box sits above it, with room for a finger around it.
const TICK = "z-10 max-lg:after:-inset-3.5";

export function SelectAll({ selection, label = "Tout sélectionner" }: { selection: Selection; label?: string }) {
  return (
    <Checkbox
      className={TICK}
      checked={selection.all}
      indeterminate={selection.chosen.length > 0 && !selection.all}
      onCheckedChange={(v) => selection.toggleAll(v === true)}
      aria-label={label}
    />
  );
}

export function SelectRow({ selection, id, name, className }: { selection: RowSelection; id: Id; name: string; className?: string }) {
  return (
    <Checkbox
      className={cn(TICK, className)}
      checked={selection.has(id)}
      onCheckedChange={(v) => selection.toggle(id, v === true)}
      aria-label={`Sélectionner ${name}`}
    />
  );
}

export function SelectionBar({ selection, feminine, className, children }: { selection: { chosen: unknown[]; clear: () => void }; feminine?: boolean; className?: string; children: React.ReactNode }) {
  const n = selection.chosen.length;
  if (n === 0) return null;
  return (
    <div role="region" aria-label="Actions sur la sélection" className={cn("sticky bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-2 rounded-xl border border-line-strong bg-popover px-3 py-2 shadow-lg max-lg:[&_button]:min-h-11", className)}>
      <span className="px-1 text-sm font-medium tabular-nums" aria-live="polite">{n}<span className="max-sm:sr-only"> sélectionné{feminine ? "e" : ""}{n > 1 ? "s" : ""}</span></span>
      {children}
      <Button size="icon-sm" variant="ghost" className="max-lg:min-w-11" aria-label="Annuler la sélection" onClick={selection.clear}>
        <X className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

/** Three names, then how many more. */
export const listNames = (names: string[]) =>
  names.slice(0, 3).join(", ") + (names.length > 3 ? ` et ${names.length - 3} autre${names.length > 4 ? "s" : ""}` : "");

/** Says what goes before a selection is deleted. Without `onConfirm`, nothing in it can go. */
export function ConfirmDelete({ title, action = "Supprimer", harmless, children, onClose, onConfirm }: { title: string; /** What the button says. */ action?: string; /** Nothing is lost: the button is not red. */ harmless?: boolean; children: React.ReactNode; onClose: () => void; onConfirm?: () => void }) {
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription render={<div />} className="space-y-2">{children}</AlertDialogDescription>
        <div className="flex justify-end gap-2 max-lg:[&_button]:min-h-11">
          <AlertDialogCancel size="sm">{onConfirm ? "Annuler" : "Fermer"}</AlertDialogCancel>
          {onConfirm && <Button size="sm" variant={harmless ? "default" : "destructive"} onClick={onConfirm}>{action}</Button>}
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function PostponeMenu({ disabled, onPick }: { disabled: boolean; onPick: (days: number) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={disabled} render={<Button size="sm" variant="outline" />}><span>Reporter<span className="max-sm:sr-only"> la relance</span></span></DropdownMenuTrigger>
      <DropdownMenuContent side="top" className="w-44">
        {([[1, "Demain"], [3, "Dans 3 jours"], [7, "Dans 1 semaine"], [30, "Dans 1 mois"]] as const).map(([days, label]) => (
          <DropdownMenuItem key={days} onClick={() => onPick(days)}>{label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
