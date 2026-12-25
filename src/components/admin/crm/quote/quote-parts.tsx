"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { euros, frDate, type QuoteDetail, type QuoteSchedule, type QuoteSummary } from "@/lib/crm-types";
import { QUOTE_STATUS } from "@/lib/quote";
import { deleteQuote, newQuoteVersion } from "@/app/admin/(crm)/crm/devis/actions";
import { Chip } from "@/components/admin/ds/chip";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { useQuoteAction } from "./use-quote-action";

export function QuoteChip({ status }: { status: QuoteSummary["status"] }) {
  return <Chip tone={QUOTE_STATUS[status].tone}>{QUOTE_STATUS[status].label}</Chip>;
}

export function Problem({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-lg bg-[var(--color-status-danger-soft)] px-3 py-2 text-sm text-[var(--color-status-danger-text)]">{children}</p>
  );
}

/** What the client pays now, and later. */
export function PaymentBox({ schedule }: { schedule: QuoteSchedule | null }) {
  if (!schedule) return <p className="text-[13px] text-muted-foreground">Indiquez la date de départ pour calculer l&apos;acompte.</p>;
  const parts = schedule.balance_due_on
    ? [
        ["Acompte 33 %", schedule.deposit_cents, "à la réservation"],
        ["Solde", schedule.balance_cents, `avant le ${frDate(schedule.balance_due_on)}`],
      ] as const
    : [["Total à régler maintenant", schedule.deposit_cents, "Départ dans moins de 40 jours"]] as const;
  return (
    <dl className="flex divide-x divide-line rounded-lg border border-line">
      {parts.map(([label, cents, when]) => (
        <div key={label} className="min-w-0 flex-1 px-3 py-2.5">
          <dt className="text-[13px]">{label}</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">{euros(cents)}</dd>
          <dd className="text-[13px] text-muted-foreground tabular-nums">{when}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A sent quote never changes: changing it means preparing the next version. */
export function VersionDialog({ quote, open, onClose, finalFocus }: { quote: { id: number; version: number }; open: boolean; onClose: () => void; finalFocus?: () => HTMLElement | true }) {
  const { run, pending, error, setError } = useQuoteAction();
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !pending) { setError(null); onClose(); } }}>
      <DialogContent finalFocus={finalFocus} className={phoneSheet}>
        <DialogTitle className="pr-10">Préparer la version {quote.version + 1} ?</DialogTitle>
        <DialogDescription>
          Tout est recopié dans un nouveau brouillon. La version {quote.version} reste consultable telle que le client l&apos;a reçue.
        </DialogDescription>
        <Problem>{error}</Problem>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>Annuler</Button>
          <Button autoFocus disabled={pending} onClick={() => run(() => newQuoteVersion(quote.id))}>
            {pending ? "Préparation…" : `Préparer la version ${quote.version + 1}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** For a quote opened by mistake. One the client has received never goes away. */
export function DeleteDraftDialog({ quote, open, onClose }: { quote: QuoteDetail; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { run, pending, error, setError } = useQuoteAction();
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !pending) { setError(null); onClose(); } }}>
      <DialogContent className={phoneSheet}>
        <DialogTitle className="pr-10">Supprimer ce brouillon ?</DialogTitle>
        <DialogDescription>
          {quote.version > 1
            ? `La version ${quote.version - 1}, que le client a reçue, reste en place.`
            : quote.request.goes_with_draft
              ? "Il n'a jamais été envoyé. Le voyage ajouté avec lui part aussi ; la fiche du client reste."
              : "Il n'a jamais été envoyé. La fiche et la demande du client restent."}
        </DialogDescription>
        <Problem>{error}</Problem>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>Annuler</Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => run(async () => {
              const res = await deleteQuote(quote.id);
              if (res.error) return res;
              toast.success("Brouillon supprimé.");
              router.replace("/admin/crm/devis");
              router.refresh();
              return {};
            })}
          >
            {pending ? "Suppression…" : "Supprimer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
