"use client";

import { useState } from "react";
import { toast } from "sonner";
import { askReport } from "@/app/admin/(crm)/crm/rapports/actions";
import { Textarea } from "@/components/admin/ui/textarea";
import { FormDialog } from "../record/form-dialog";

/** An apporteur sees no amount: an administrator prepares that report and sends it (RG26). */
export function AskDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [missing, setMissing] = useState(false);
  return (
    <FormDialog
      open
      onClose={onClose}
      finalFocus={() => true}
      title="Demander un rapport avec montants"
      submit="Envoyer"
      dirty={text.trim() !== ""}
      check={() => { setMissing(!text.trim()); return !!text.trim(); }}
      save={() => askReport(text.trim())}
      onSaved={() => { onClose(); toast.success("Demande envoyée à la direction"); }}
    >
      <div className="grid gap-1.5">
        <label htmlFor="ask-report" className="text-[13px] font-medium">De quoi avez-vous besoin ?</label>
        <Textarea id="ask-report" rows={3} maxLength={500} value={text} onChange={(e) => { setText(e.target.value); setMissing(false); }} placeholder="Par exemple : mes ventes au Maroc cette année" aria-invalid={missing} aria-describedby={missing ? "ask-report-error" : "ask-report-hint"} />
        {missing
          ? <p id="ask-report-error" role="alert" className="text-[13px] text-destructive">Écrivez ce dont vous avez besoin.</p>
          : <p id="ask-report-hint" className="text-[13px] text-muted-foreground">La direction reçoit une notification et vous répond par email.</p>}
      </div>
    </FormDialog>
  );
}
