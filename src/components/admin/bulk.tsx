"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { ChevronDown, Star, StarOff, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDelete } from "@/components/admin/crm/selection";
import { Button } from "@/components/admin/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/admin/ui/dropdown-menu";

// What the floating bar of the site's lists can do to the ticked rows (see DataTable's `bulk`).

export type BulkResult = { done: number };

/** Runs an action on the ticked rows and says how many it changed. */
export function useBulk() {
  const [pending, start] = useTransition();
  const run = (action: () => Promise<BulkResult>, onDone: (done: number) => void) =>
    start(async () => {
      try {
        onDone((await action()).done);
      } catch (err) {
        unstable_rethrow(err);
        toast.error("L'action n'a pas abouti. Votre sélection est toujours là : réessayez.");
      }
    });
  return { pending, run };
}

/** Without `onConfirm`, nothing ticked can be deleted and the window only says why. */
export function BulkDelete({ pending, title, children, onConfirm }: {
  pending: boolean;
  title: string;
  children: React.ReactNode;
  onConfirm?: () => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button size="sm" variant="destructive" disabled={pending} onClick={() => setAsking(true)}>
        <Trash2 aria-hidden />
        Supprimer
      </Button>
      {asking && (
        <ConfirmDelete
          title={title}
          onClose={() => setAsking(false)}
          onConfirm={onConfirm && (() => {
            setAsking(false);
            onConfirm();
          })}
        >
          {children}
        </ConfirmDelete>
      )}
    </>
  );
}

export type BulkChange = { label: string; icon: React.ReactNode; onPick: () => void };

/** Only offers the changes that would do something to the ticked rows. */
export function BulkChanges({ pending, changes }: { pending: boolean; changes: (BulkChange | false)[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={pending} render={<Button size="sm" variant="outline" />}>
        Modifier
        <ChevronDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" className="w-56 max-lg:[&_[role=menuitem]]:min-h-11">
        {changes.map((c) => c && (
          <DropdownMenuItem key={c.label} onClick={c.onPick}>
            {c.icon}
            {c.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The two "mis en avant" changes, the same for trips and destinations. */
export const featureChanges = (rows: { featured: boolean }[], pick: (action: "feature" | "unfeature") => void): (BulkChange | false)[] => [
  rows.some((r) => !r.featured) && { label: "Mettre en avant", icon: <Star aria-hidden />, onPick: () => pick("feature") },
  rows.some((r) => r.featured) && { label: "Ne plus mettre en avant", icon: <StarOff aria-hidden />, onPick: () => pick("unfeature") },
];
