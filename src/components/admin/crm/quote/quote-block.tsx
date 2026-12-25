"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Check, FileText, Mail, Pencil, Plus, Send } from "lucide-react";
import { daysUntil, euros, frDate, type LastMessage, type QuoteSummary } from "@/lib/crm-types";
import { acceptQuote, openQuote, refuseQuote } from "@/app/admin/(crm)/crm/devis/actions";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { useCompose } from "@/components/admin/crm/compose/compose";
import { LostReason } from "@/components/admin/crm/lost-reason";
import { cn } from "@/lib/utils";
import { Problem, QuoteChip, VersionDialog } from "./quote-parts";
import { useQuoteAction } from "./use-quote-action";

const href = (q: QuoteSummary) => `/admin/crm/devis/${q.id}`;

/** "aujourd'hui" or "le 22/12/2026". */
const when = (iso: string | null) => (!iso ? "" : daysUntil(iso) === 0 ? "aujourd'hui" : `le ${frDate(iso)}`);

function situation(q: QuoteSummary): string {
  switch (q.status) {
    case "brouillon": return "Pas encore envoyé au client";
    case "envoye": return `Envoyé ${when(q.sent_at)} · valable jusqu'au ${frDate(q.valid_until)}`;
    case "accepte": return `Accepté ${when(q.closed_at)}`;
    case "refuse": return `Refusé ${when(q.closed_at)}${q.refusal_reason ? ` · ${q.refusal_reason}` : ""}`;
    case "expire": return `Envoyé ${when(q.sent_at)} · expiré depuis le ${frDate(q.valid_until)}`;
  }
}

/** The quote of a request, where the request is read: its state, and the one thing to do next. */
export function QuoteBlock({ requestId, quotes, open, lost, hasTrip, due = false, last, canWrite = false }: { requestId: number; quotes: QuoteSummary[]; open: boolean; lost: boolean; hasTrip: boolean;
  /** The follow-up planned for this request has come. */
  due?: boolean; last?: LastMessage | null; canWrite?: boolean;
}) {
  const { write } = useCompose();
  const [dialog, setDialog] = useState<"accept" | "refuse" | "version" | null>(null);
  const { run, pending, error, setError } = useQuoteAction();
  const [q, ...older] = quotes;

  function close() {
    if (pending) return;
    setDialog(null);
    setError(null);
  }

  if (!q) {
    return (
      <div className="space-y-3 border-t border-line p-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="eyebrow">Devis</h3>
            <p className="mt-1 text-sm">Aucun devis pour cette demande.</p>
          </div>
          <Button variant="outline" className="max-lg:h-11 max-sm:w-full" disabled={pending} onClick={() => run(() => openQuote(requestId))}>
            <Plus aria-hidden />
            {pending ? "Préparation…" : "Préparer un devis"}
          </Button>
        </div>
        <Problem>{error}</Problem>
      </div>
    );
  }

  const { schedule } = q;
  const chased = last && q.sent_at && Date.parse(last.at) >= Date.parse(q.sent_at) ? last : null;
  // Left without an answer until its follow-up day: writing comes before hoping.
  const chase = canWrite && (due || (daysUntil(q.valid_until) === 0 && !(chased && daysUntil(chased.at) === 0)));
  const reason = q.status === "refuse" ? "Proposer autre chose" : q.status === "expire" ? "Préparer une nouvelle version" : "Modifier";
  const view = (label: string) => (
    <Link href={href(q)} className={cn(buttonVariants({ variant: "outline" }), "max-lg:h-11")}>
      <FileText aria-hidden />
      {label}
    </Link>
  );
  const change = open && (
    <Button variant={q.status === "expire" ? "accent" : "outline"} className="max-lg:h-11" onClick={() => setDialog("version")}>
      <Pencil aria-hidden />
      {reason}
    </Button>
  );

  return (
    <div className="space-y-3 border-t border-line p-4 sm:px-5">
      <h3 className="eyebrow">Devis</h3>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="font-semibold tabular-nums">{q.reference}</span>
            {q.version > 1 && <span>· version {q.version}</span>}
            <QuoteChip status={q.status} />
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">{situation(q)}</p>
          {chased && ["envoye", "expire"].includes(q.status) && <p className="text-[13px] text-muted-foreground tabular-nums">Relancé {when(chased.at)}</p>}
        </div>
        {q.status === "brouillon" && q.total_cents === 0
          ? <p className="text-sm text-muted-foreground">Prix à saisir</p>
          : <p className="text-xl leading-tight font-semibold tabular-nums">{euros(q.total_cents)}</p>}
      </div>

      {q.status === "accepte" && !hasTrip && (
        <div className="rounded-lg bg-[var(--color-status-success-soft)] px-3 py-2.5 text-sm text-[var(--color-status-success-text)]">
          <p className="font-semibold">Dossier de voyage {q.reference} créé.</p>
          {schedule && <p>En attente {schedule.balance_due_on ? "de l'acompte" : "du règlement"} : {euros(schedule.deposit_cents)}.</p>}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {q.status === "brouillon" && (open ? (
          <Link href={href(q)} className={cn(buttonVariants({ variant: "outline" }), "max-lg:h-11 max-sm:w-full")}>
            <Pencil aria-hidden />
            Continuer le devis
          </Link>
        ) : view("Voir le devis"))}
        {q.status === "envoye" && (
          <>
            {open && chase && (
              <Button variant="accent" className="max-lg:h-11 max-sm:w-full" onClick={() => write({ quote_id: q.id }, "relance")}>
                <Send aria-hidden />
                Relancer le client
              </Button>
            )}
            {!lost && (
              <Button variant={open && chase ? "outline" : "accent"} className="max-lg:h-11 max-sm:w-full" onClick={() => setDialog("accept")}>
                <Check aria-hidden />
                Le client accepte
              </Button>
            )}
            {open && canWrite && !chase && <Button variant="outline" className="max-lg:h-11" onClick={() => write({ quote_id: q.id }, "relance")}><Mail aria-hidden />Relancer</Button>}
            {view("Voir")}
            {change}
            {open && <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive max-lg:h-11" onClick={() => setDialog("refuse")}>Refusé</Button>}
          </>
        )}
        {q.status === "refuse" && <>{view("Voir le devis")}{change}</>}
        {q.status === "expire" && <>{change}{open && canWrite && <Button variant="outline" className="max-lg:h-11" onClick={() => write({ quote_id: q.id }, "libre")}><Mail aria-hidden />Écrire</Button>}{view("Voir le devis")}</>}
        {q.status === "accepte" && view("Voir le devis")}
      </div>

      {older.length > 0 && (
        <ul className="divide-y divide-line border-t border-line text-[13px]">
          {older.map((o) => (
            <li key={o.id} className="flex items-center gap-2 text-muted-foreground">
              <Link href={href(o)} className="inline-flex items-center py-2 font-medium text-foreground underline underline-offset-4 max-lg:min-h-11">Version {o.version}</Link>
              <span>remplacée</span>
              <span className="ml-auto tabular-nums">{euros(o.total_cents)}</span>
            </li>
          ))}
        </ul>
      )}

      <VersionDialog quote={q} open={dialog === "version"} onClose={() => setDialog(null)} />

      <Dialog open={dialog === "accept"} onOpenChange={(o) => !o && close()}>
        <DialogContent className={phoneSheet}>
          <DialogTitle className="pr-10">Le client accepte ce devis ?</DialogTitle>
          <DialogDescription>
            Le dossier de voyage sera créé avec les dates et les prix du devis, et la demande passera à « Gagné ».
          </DialogDescription>
          {schedule && (
            <p className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2.5">
              <span>{schedule.balance_due_on ? "Acompte à recevoir" : "Règlement à recevoir"}</span>
              <span className="font-semibold tabular-nums">{euros(schedule.deposit_cents)}</span>
            </p>
          )}
          <Problem>{error}</Problem>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={close}>Annuler</Button>
            <Button
              variant="accent"
              autoFocus
              disabled={pending}
              onClick={() => run(() => acceptQuote(q.id), () => { setDialog(null); toast.success("Dossier de voyage créé."); })}
            >
              {pending ? "Création…" : "Créer le dossier"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "refuse"} onOpenChange={(o) => !o && close()}>
        <DialogContent className={phoneSheet}>
          <DialogTitle className="pr-10">Devis refusé</DialogTitle>
          <DialogDescription>La demande reste ouverte : vous pourrez proposer une nouvelle version.</DialogDescription>
          <LostReason
            question="Pourquoi ?"
            confirmLabel="Confirmer"
            pending={pending}
            onCancel={close}
            onConfirm={(why) => run(() => refuseQuote(q.id, why), () => { setDialog(null); toast.success("Devis marqué comme refusé."); })}
          />
          <Problem>{error}</Problem>
        </DialogContent>
      </Dialog>
    </div>
  );
}
