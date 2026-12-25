"use client";

import { useRef, useState } from "react";
import { FileText, Send } from "lucide-react";
import { euros, frDate, type QuoteDetail } from "@/lib/crm-types";
import { addDays, frDay, today } from "@/lib/quote";
import { markQuoteSent, sendQuote } from "@/app/admin/(crm)/crm/devis/actions";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { TOUCH } from "@/components/admin/editor/touch";
import { cn } from "@/lib/utils";
import { Label } from "../inline-editor";
import { Problem } from "./quote-parts";
import { useQuoteAction } from "./use-quote-action";

type Mail = { to: string; subject: string; message: string };

function draftMail(q: QuoteDetail, signature: string): Mail {
  const title = q.contact.civility === "Mme" ? " Madame" : q.contact.civility === "M." ? " Monsieur" : "";
  return {
    to: q.contact.email ?? "",
    subject: `Votre devis${q.destination ? ` ${q.destination}` : ""}, ${q.reference}`,
    // Written by the CRM from the "Envoi du devis" template; the rest is for a CRM that does not send it yet.
    ...q.mail,
    message: q.mail ? `${q.mail.message}\n\n${signature}` : [
      `Bonjour${title ? `${title} ${q.contact.last_name}` : ""},`,
      `Voici le devis de votre séjour, du ${frDay(q.departure_on!)} au ${frDay(q.return_on!)}. Il est valable jusqu'au ${frDate(q.valid_until)}.`,
      "Je reste disponible pour toute question.",
      signature,
    ].join("\n\n"),
  };
}

/** The last look before the client gets it. What is typed here survives closing the window. */
export function SendDialog({ quote, signature, open, onClose, onSent }: {
  quote: QuoteDetail;
  signature: string;
  open: boolean;
  onClose: () => void;
  onSent: (message: string) => void;
}) {
  const [edits, setEdits] = useState<Partial<Mail>>({});
  const [wrong, setWrong] = useState<keyof Mail | null>(null);
  const { run, pending, error, setError } = useQuoteAction();
  const to = useRef<HTMLInputElement>(null);
  const message = useRef<HTMLTextAreaElement>(null);
  if (!quote.departure_on || !quote.return_on) return null; // incomplete: the editor never opens this
  const mail = { ...draftMail(quote, signature), ...edits };

  const field = (k: keyof Mail) => ({
    id: `mail-${k}`,
    value: mail[k],
    disabled: pending,
    "aria-invalid": wrong === k,
    "aria-describedby": wrong === k ? `mail-${k}-err` : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setEdits((p) => ({ ...p, [k]: e.target.value }));
      if (wrong === k) setWrong(null);
    },
  });
  const problem = (k: keyof Mail, text: string) => wrong === k && <span id={`mail-${k}-err`} role="alert" className="text-[13px] text-destructive">{text}</span>;

  function send(e: React.FormEvent) {
    e.preventDefault();
    const clean = { to: mail.to.trim(), subject: mail.subject.trim(), message: mail.message.trim() };
    const bad = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.to) ? "to" : !clean.subject ? "subject" : !clean.message ? "message" : null;
    setWrong(bad);
    if (bad) return document.getElementById(`mail-${bad}`)?.focus();
    run(() => sendQuote(quote.id, clean), () => onSent(`Devis envoyé à ${clean.to}.`));
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !pending) { setError(null); onClose(); } }}>
      <DialogContent
        initialFocus={() => (mail.to ? message.current : to.current)}
        className={cn(TOUCH, "block max-h-[calc(100dvh-2rem)] overflow-y-auto p-0 max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-0 max-sm:rounded-none sm:max-w-xl")}
      >
        <form noValidate onSubmit={send} className="flex min-h-full flex-col">
          <div className="flex-1 space-y-4 p-5">
            <DialogTitle className="pr-10">Envoyer le devis</DialogTitle>
            <Label text="À">
              <Input ref={to} type="email" autoComplete="off" maxLength={255} {...field("to")} />
              {problem("to", "Indiquez une adresse email valide.")}
            </Label>
            <Label text="Objet">
              <Input maxLength={255} {...field("subject")} />
              {problem("subject", "Donnez un objet à l'email.")}
            </Label>
            <Label text="Message">
              <Textarea ref={message} maxLength={5000} className="max-h-72" {...field("message")} />
              {problem("message", "Écrivez un message.")}
            </Label>
            <a
              href={`/admin/crm/devis/${quote.id}/pdf`}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-11 items-center gap-2.5 rounded-lg border border-line px-3 py-2 outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-accent"
            >
              <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate font-medium">{quote.filename}</span>
              <span className="font-semibold tabular-nums">{euros(quote.total_cents)}</span>
            </a>
            <p className="text-[13px] text-muted-foreground">
              La demande passera à « Devis envoyé », avec une relance le {frDay(addDays(today(), 3))}.
            </p>
            <Problem>{error}</Problem>
          </div>
          <DialogFooter className="mx-0 mb-0 max-sm:sticky max-sm:bottom-0 max-sm:rounded-none max-sm:bg-card max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button
              type="button"
              variant="ghost"
              className="sm:mr-auto"
              disabled={pending}
              onClick={() => run(() => markQuoteSent(quote.id), () => onSent("Devis marqué comme envoyé. Aucun email n'est parti."))}
            >
              Déjà envoyé autrement
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => { setError(null); onClose(); }}>Annuler</Button>
            <Button type="submit" variant="accent" disabled={pending}>
              <Send aria-hidden />
              {pending ? "Envoi…" : "Envoyer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
