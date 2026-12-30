"use client";

import { useState } from "react";
import { today } from "@/lib/quote";
import { dateProblem } from "@/lib/report";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";

export function DatesDialog({ from, to, onClose, onChoose }: { from: string; to: string; onClose: () => void; onChoose: (from: string, to: string) => void }) {
  const now = today();
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to > now ? now : to);
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={cn(phoneSheet, TOUCH, "sm:max-w-md")}>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const wrong = dateProblem(start, end);
            setError(wrong);
            if (wrong) e.currentTarget.querySelector<HTMLInputElement>(start ? "[name=au]" : "[name=du]")?.focus();
            else onChoose(start, end);
          }}
        >
          <DialogTitle className="pr-10">Choisir les dates</DialogTitle>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid min-w-0 gap-1.5 text-[13px] font-medium">Du<Input type="date" name="du" min="2000-01-01" max={now} value={start} onChange={(e) => { setStart(e.target.value); setError(null); }} aria-invalid={!!error} aria-describedby={error ? "dates-error" : undefined} /></label>
            <label className="grid min-w-0 gap-1.5 text-[13px] font-medium">Au<Input type="date" name="au" min="2000-01-01" max={now} value={end} onChange={(e) => { setEnd(e.target.value); setError(null); }} aria-invalid={!!error} aria-describedby={error ? "dates-error" : undefined} /></label>
          </div>
          {error && <p id="dates-error" role="alert" className="text-[13px] text-destructive">{error}</p>}
          <DialogFooter className="max-sm:flex-row max-sm:[&>button]:flex-1">
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
            <Button type="submit">Afficher</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
