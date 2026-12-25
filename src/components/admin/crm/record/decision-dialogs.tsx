"use client";

import { startTransition, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import type { QuoteSummary, TravelRequest } from "@/lib/crm-types";
import { money } from "@/lib/trip";
import { moveCard } from "@/app/admin/(crm)/crm/actions";
import { acceptQuote, refuseQuote } from "@/app/admin/(crm)/crm/devis/actions";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { LostReason } from "../lost-reason";
import { Problem } from "../quote/quote-parts";
import { useQuoteAction } from "../quote/use-quote-action";
import type { DialogProps } from "./form-dialog";
import { nameOf } from "./steps";

type Props = DialogProps & { onSaved: () => void };

export function AcceptDialog({ quote: q, name, open, onClose, onSaved, finalFocus }: Props & { quote: QuoteSummary; name: string }) {
  const { run, pending, error } = useQuoteAction();
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent finalFocus={finalFocus} className={phoneSheet}>
        <DialogTitle className="pr-10">Le client accepte ce devis ?</DialogTitle>
        <DialogDescription>Le dossier de voyage « {name} » sera créé avec les dates et les prix du devis.</DialogDescription>
        {q.schedule && (
          <p className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2.5">
            <span>{q.schedule.balance_due_on ? "Acompte à recevoir" : "Règlement à recevoir"}</span>
            <span className="font-semibold tabular-nums">{money(q.schedule.deposit_cents)}</span>
          </p>
        )}
        <Problem>{error}</Problem>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>Annuler</Button>
          <Button variant="accent" autoFocus disabled={pending} onClick={() => run(() => acceptQuote(q.id), () => { toast.success("Dossier de voyage créé."); startTransition(onSaved); })}>
            {pending ? "Création…" : "Créer le dossier"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RefuseDialog({ quote: q, open, onClose, onSaved, finalFocus }: Props & { quote: QuoteSummary }) {
  const { run, pending, error } = useQuoteAction();
  const close = () => !pending && onClose();
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent finalFocus={finalFocus} className={phoneSheet}>
        <DialogTitle className="pr-10">Le client refuse ce devis</DialogTitle>
        <DialogDescription>Le voyage reste ouvert : vous pourrez proposer une nouvelle version.</DialogDescription>
        <LostReason question="Pourquoi ?" confirmLabel="Noter le refus" pending={pending} onCancel={close}
          onConfirm={(why) => run(() => refuseQuote(q.id, why), () => { toast.success("Refus noté."); startTransition(onSaved); })} />
        <Problem>{error}</Problem>
      </DialogContent>
    </Dialog>
  );
}

export function LostDialog({ request: r, open, onClose, onSaved, finalFocus }: Props & { request: TravelRequest }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const close = () => !pending && onClose();
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent finalFocus={finalFocus} className={phoneSheet}>
        <DialogTitle className="pr-10">Voyage perdu</DialogTitle>
        <DialogDescription>{nameOf(r)}. Vous pourrez le rouvrir plus tard.</DialogDescription>
        <LostReason question="Pourquoi ce voyage ne se fait pas ?" confirmLabel="Marquer comme perdu" pending={pending} onCancel={close}
          onConfirm={(why) => start(async () => {
            setError(null);
            try {
              const res = await moveCard(r.id, "perdu", why);
              if (!res.ok) return setError(res.error);
              toast.success("Voyage marqué comme perdu.");
              startTransition(onSaved);
            } catch (e) {
              unstable_rethrow(e);
              setError("Le CRM n'a pas répondu. Réessayez.");
            }
          })} />
        <Problem>{error}</Problem>
      </DialogContent>
    </Dialog>
  );
}
