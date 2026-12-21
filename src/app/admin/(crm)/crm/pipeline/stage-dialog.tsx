"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowRight } from "lucide-react";
import type { BoardCard } from "@/lib/crm-types";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/admin/ui/dialog";
import { LostReason } from "@/components/admin/crm/lost-reason";
import { cn } from "@/lib/utils";
import { STAGE_HUE } from "./stage-hue";

/**
 * Where a request can go from here. A sheet at the bottom of a phone, a small window on a computer.
 * "Perdu" asks why in the same place. `card` null means closed.
 */
export function StageDialog({ card, losing, onClose, onMove }: {
  card: BoardCard | null;
  /** Opens on the reason straight away: the card was dropped on "Perdu". */
  losing: boolean;
  onClose: () => void;
  onMove: (card: BoardCard, stage: string, reason?: string) => void;
}) {
  // The last card stays on screen while the window closes.
  const [shown, setShown] = useState(card);
  const [asking, setAsking] = useState(losing);
  const choices = useRef<HTMLUListElement>(null);
  if (card && card !== shown) {
    setShown(card);
    setAsking(losing);
  }

  function close() {
    onClose();
    setShown((c) => (c ? { ...c } : c)); // a new object, so that reopening the same card starts from the list again
  }

  function back() {
    flushSync(() => setAsking(false)); // the list must be there to receive the focus
    choices.current?.querySelector<HTMLButtonElement>("li:last-child button")?.focus(); // "Perdu"
  }

  return (
    <Dialog open={card !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent
        // The button of the card in its new column, or the one that opened the window.
        finalFocus={() => (shown && document.getElementById(`etape-${shown.id}`)) || true}
        className="max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] max-sm:data-open:slide-in-from-bottom max-sm:data-closed:slide-out-to-bottom motion-reduce:animate-none"
      >
        {shown && (
          <>
            <div className="space-y-1.5 pr-10">
              <DialogTitle>{asking ? "Marquer perdue" : "Changer d'étape"}</DialogTitle>
              <DialogDescription>
                {shown.contact_name} · {shown.destination ?? "Destination à préciser"}
              </DialogDescription>
            </div>
            {asking ? (
              <LostReason
                cancelLabel={losing ? "Annuler" : "Retour"}
                onCancel={() => (losing ? close() : back())}
                onConfirm={(reason) => onMove(shown, "perdu", reason)}
              />
            ) : (
              <div className="space-y-2">
                <p className="flex items-center gap-2.5 px-3 text-[13px] text-muted-foreground">
                  <span aria-hidden className={cn("size-2 rounded-full", STAGE_HUE[shown.stage])} />
                  Actuellement : {shown.stage_label}
                </p>
                <ul ref={choices} className="space-y-2">
                  {shown.allowed_next.map((s) => (
                    <li key={s.value}>
                      <button
                        type="button"
                        onClick={() => (s.value === "perdu" ? setAsking(true) : onMove(shown, s.value))}
                        className={cn(
                          "flex h-12 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-line-strong px-3 text-left text-sm font-medium outline-none hover:border-foreground hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-accent",
                          s.value === "perdu" && "text-destructive",
                        )}
                      >
                        <span aria-hidden className={cn("size-2 rounded-full", STAGE_HUE[s.value])} />
                        {s.value === "perdu" ? `${s.label}…` : s.label}
                        {s.value !== "perdu" && <ArrowRight className="ml-auto size-4 text-muted-foreground" aria-hidden />}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
