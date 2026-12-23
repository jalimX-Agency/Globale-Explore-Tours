"use client";

import { useState } from "react";
import { Download, Pencil } from "lucide-react";
import { frDate, type QuoteDetail } from "@/lib/crm-types";
import { QUOTE_STATUS } from "@/lib/quote";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { PaymentBox, VersionDialog } from "./quote-parts";
import { QuotePage, Section, type QuoteTab } from "./quote-page";

function explain(q: QuoteDetail, editable: boolean): string {
  if (q.status === "brouillon") return "La demande est fermée : rouvrez-la depuis la fiche du client pour continuer ce devis.";
  if (!q.is_latest) return "Une version plus récente l'a remplacé. Elle se trouve dans la fiche du client.";
  if (q.status === "accepte") return `Le client a accepté ce devis le ${frDate(q.closed_at)}. Le dossier de voyage reprend ses dates et ses prix.`;
  if (!editable) return "Un devis envoyé ne change plus : le client a ce document.";
  return `Un devis envoyé ne change plus : le client a ce document. « Modifier » prépare la version ${q.version + 1}, et celle-ci reste consultable.`;
}

/** A quote the client already has: to read, download, or carry on in a new version. */
export function QuoteReader({ quote: q }: { quote: QuoteDetail }) {
  const [tab, setTab] = useState<QuoteTab>("apercu");
  const [asking, setAsking] = useState(false);
  const editable = q.is_latest && q.request.open && ["envoye", "refuse", "expire"].includes(q.status);

  const actions = (
    <>
      <a data-slot="button" href={`/admin/crm/devis/${q.id}/pdf`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
        <Download aria-hidden />
        PDF
      </a>
      {editable && (
        <Button variant="outline" onClick={() => setAsking(true)}>
          <Pencil aria-hidden />
          Modifier
        </Button>
      )}
    </>
  );

  return (
    <>
      <QuotePage quote={q} paper={q} tab={tab} onTab={setTab} formLabel="Détails" actions={actions} bottom={<div className="flex gap-2 *:flex-1">{actions}</div>}>
        <Section title={q.is_latest ? QUOTE_STATUS[q.status].label : "Version remplacée"}>
          <p className="max-w-prose">{explain(q, editable)}</p>
          {q.sent_at && (
            <p className="text-[13px] text-muted-foreground tabular-nums">Envoyé le {frDate(q.sent_at)} · valable jusqu&apos;au {frDate(q.valid_until)}</p>
          )}
          {q.refusal_reason && <p className="text-[13px] text-muted-foreground">Motif du refus : {q.refusal_reason}</p>}
        </Section>
        <Section title="Paiement"><PaymentBox schedule={q.schedule} /></Section>
      </QuotePage>
      <VersionDialog quote={q} open={asking} onClose={() => setAsking(false)} />
    </>
  );
}
