"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Send } from "lucide-react";
import { euros, type QuoteDetail } from "@/lib/crm-types";
import { quoteSchedule, quoteTotal, today } from "@/lib/quote";
import { saveQuote, type QuoteValues } from "@/app/admin/(crm)/crm/devis/actions";
import { UnsavedGuard } from "@/components/admin/editor/unsaved-guard";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { Label } from "../inline-editor";
import { cents, priceText, QuoteLines, toLine, type LineDraft } from "./quote-lines";
import { QuotePage, Section, type QuoteTab } from "./quote-page";
import { DeleteDraftDialog, PaymentBox, Problem } from "./quote-parts";
import { SendDialog } from "./send-dialog";
import { useQuoteAction } from "./use-quote-action";

type Draft = { subject: string; from: string; to: string; travelers: string; program: string; validity: string; lines: LineDraft[] };
type Errors = Partial<Record<"subject" | "from" | "to" | "lines", string>> & { lineKey?: string };

const toDraft = (q: QuoteDetail): Draft => ({
  subject: q.subject,
  from: q.departure_on ?? "",
  to: q.return_on ?? "",
  travelers: String(q.travelers_count ?? 1),
  program: q.program ?? "",
  validity: String(q.validity_days),
  // Numbered rather than random: the server and the browser must agree on the first render.
  lines: q.lines.map((l, i) => ({ key: `l${i}`, label: l.label, quantity: String(l.quantity), price: priceText(l.unit_price_cents), vat_rate: l.vat_rate })),
});

const between = (text: string, max: number) => Math.min(max, Math.max(1, Number(text) || 1));

/** What is saved: a line added but left empty is not a line. */
const toValues = (d: Draft): QuoteValues => ({
  subject: d.subject.trim(),
  departure_on: d.from || null,
  return_on: d.to || null,
  travelers_count: between(d.travelers, 200),
  program: d.program.trim(),
  validity_days: between(d.validity, 90),
  lines: d.lines.map(toLine).filter((l) => l.label || l.unit_price_cents !== 0),
});

/** What stops the quote from leaving; the CRM checks the same things (Quote::missing). */
function check(d: Draft): Errors {
  const unread = d.lines.find((l) => cents(l.price) === null);
  const unnamed = d.lines.find((l) => cents(l.price) !== 0 && !l.label.trim());
  const e: Errors = {
    subject: d.subject.trim() ? undefined : "Donnez un titre au séjour.",
    from: !d.from ? "Date obligatoire." : d.from < today() ? "Cette date est déjà passée." : undefined,
    to: !d.to ? "Date obligatoire." : d.from && d.to < d.from ? "Le retour est avant le départ." : undefined,
  };
  if (unread) return { ...e, lines: "Montant illisible. Exemple : 1 450,50", lineKey: unread.key };
  if (quoteTotal(d.lines.map(toLine)) <= 0) return { ...e, lines: "Ajoutez au moins un prix." };
  if (unnamed) return { ...e, lines: "Donnez un nom à ce prix.", lineKey: unnamed.key };
  return e;
}

export function QuoteEditor({ quote, signature, canDelete }: { quote: QuoteDetail; signature: string; canDelete: boolean }) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(quote); // as the CRM last answered
  const [d, setD] = useState(() => toDraft(quote));
  const [kept, setKept] = useState(() => JSON.stringify(toValues(toDraft(quote))));
  const [saved, setSaved] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [tab, setTab] = useState<QuoteTab>("saisie");
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { run, pending, error } = useQuoteAction();

  const { phone, email, address, country } = current.contact;
  const missing = [!phone && "téléphone", !email && "email", !address && "adresse", !country && "pays"].filter(Boolean);
  const values = toValues(d);
  const dirty = JSON.stringify(values) !== kept;
  const total = quoteTotal(values.lines);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setD((p) => ({ ...p, [key]: value }));
    if (key in errors) setErrors((p) => ({ ...p, [key]: undefined, ...(key === "lines" ? { lineKey: undefined } : {}) }));
  }

  function focusError() {
    root.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }

  function save(then?: () => void) {
    const sent = values;
    run(() => saveQuote(quote.id, sent), (q) => {
      setCurrent(q);
      setKept(JSON.stringify(sent)); // text typed meanwhile stays, and stays marked as not saved
      setSaved(true);
      then?.();
    });
  }

  function onSave() {
    // A draft may be incomplete, but a price that cannot be read would be saved as zero.
    const unread = d.lines.some((l) => cents(l.price) === null);
    if (unread) {
      const { lines, lineKey } = check(d);
      flushSync(() => { setErrors((p) => ({ ...p, lines, lineKey })); setTab("saisie"); });
      return focusError();
    }
    if (dirty) save();
    else setSaved(true);
  }

  function onSend() {
    if (pending) return;
    const found = check(d);
    const wrong = Object.values(found).some(Boolean);
    flushSync(() => { setErrors(found); if (wrong) setTab("saisie"); });
    if (wrong) return focusError();
    if (dirty) save(() => setSending(true));
    else setSending(true);
  }

  const shortcut = useRef(onSave);
  useEffect(() => { shortcut.current = onSave; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "s" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      shortcut.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const status = (
    <p role="status" className="flex items-center gap-2 text-[13px] text-muted-foreground">
      {pending ? "Enregistrement…" : dirty ? (
        <><span aria-hidden className="size-2 rounded-full bg-brand-accent" />Non enregistré</>
      ) : saved ? (
        <><Check aria-hidden className="size-4 text-money" />Enregistré</>
      ) : <span className="lg:hidden">Brouillon</span>}
    </p>
  );
  const buttons = (
    <>
      <Button variant="outline" disabled={pending} title="Ctrl+S" className="max-lg:px-3" onClick={onSave}>Enregistrer</Button>
      <Button variant="accent" disabled={pending} onClick={onSend}>
        <Send aria-hidden className="max-sm:hidden" />
        Envoyer
      </Button>
    </>
  );
  const invalid = (k: "subject" | "from" | "to") => ({ "aria-invalid": !!errors[k], "aria-describedby": errors[k] ? `e-${k}` : undefined });
  const message = (k: "subject" | "from" | "to") => errors[k] && <span id={`e-${k}`} role="alert" className="text-[13px] text-destructive">{errors[k]}</span>;

  return (
    <div ref={root}>
      <QuotePage
        quote={current}
        paper={{ ...current, ...values, issued_on: today() }}
        tab={tab}
        onTab={setTab}
        formLabel="Saisie"
        status={status}
        actions={buttons}
        problem={error && !sending && <Problem>{error}</Problem>}
        bottom={
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold tabular-nums">{euros(total)}</p>
              {status}
            </div>
            <div className="flex shrink-0 gap-2">{buttons}</div>
          </div>
        }
      >
        {missing.length > 0 && (
          <p className="rounded-lg bg-sunken px-3 py-2.5 text-[13px]">
            Pas encore sur le devis : {missing.join(", ")}.{" "}
            <Link href={`/admin/crm/prospects/${quote.contact.id}`} className="inline-block font-medium underline underline-offset-2 max-lg:py-2">Compléter la fiche du client</Link>
          </p>
        )}
        <Section title="Voyage">
          <Label text="Titre du séjour">
            <Input value={d.subject} maxLength={255} onChange={(e) => set("subject", e.target.value)} {...invalid("subject")} />
            {message("subject")}
          </Label>
          <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3">
            <Label text="Départ">
              <Input type="date" value={d.from} onChange={(e) => set("from", e.target.value)} {...invalid("from")} />
              {message("from")}
            </Label>
            <Label text="Retour">
              <Input type="date" value={d.to} min={d.from || undefined} onChange={(e) => set("to", e.target.value)} {...invalid("to")} />
              {message("to")}
            </Label>
            <Label text="Voyageurs">
              <Input
                inputMode="numeric"
                value={d.travelers}
                onChange={(e) => set("travelers", e.target.value.replace(/\D/g, "").slice(0, 3))}
                onBlur={() => set("travelers", String(between(d.travelers, 200)))}
                className="tabular-nums"
              />
            </Label>
          </div>
          <Label text="Programme">
            <Textarea rows={5} maxLength={8000} value={d.program} onChange={(e) => set("program", e.target.value)} placeholder={"7 nuits en riad, petit-déjeuner inclus\nTransferts aéroport\nNon inclus : vols, déjeuners"} aria-describedby="programme-aide" className="min-h-32" />
            <span id="programme-aide" className="text-[13px] font-normal text-muted-foreground">Une ligne devient une puce sur le PDF.</span>
          </Label>
        </Section>

        <Section title="Prix">
          <QuoteLines lines={d.lines} onChange={(lines) => set("lines", lines)} error={errors.lines} errorKey={errors.lineKey} />
          <p className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-line-strong pt-3">
            <span className="text-sm">Total à payer par le client</span>
            <span className="text-xl font-semibold tabular-nums">{euros(total)}</span>
          </p>
        </Section>

        <Section title="Paiement">
          <PaymentBox schedule={quoteSchedule(total, values.departure_on, today())} />
          <p className="max-w-prose text-[13px] text-muted-foreground">
            Calculé avec vos conditions : 33 % puis solde 40 jours avant le départ, ou tout de suite si le départ est plus proche.
          </p>
          <div className="w-32">
            <Label text="Valable (jours)">
              <Input
                inputMode="numeric"
                value={d.validity}
                onChange={(e) => set("validity", e.target.value.replace(/\D/g, "").slice(0, 2))}
                onBlur={() => set("validity", String(between(d.validity, 90)))}
                className="tabular-nums"
              />
            </Label>
          </div>
        </Section>

        {canDelete && (
          <div className="pb-2">
            <Button variant="ghost" className="-ml-4 text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={pending} onClick={() => setDeleting(true)}>
              Supprimer ce brouillon
            </Button>
          </div>
        )}
      </QuotePage>

      <DeleteDraftDialog quote={current} open={deleting} onClose={() => setDeleting(false)} />

      <SendDialog
        quote={current}
        signature={signature}
        open={sending}
        onClose={() => setSending(false)}
        onSent={(text) => {
          setSending(false);
          toast.success(text);
          router.push(`/admin/crm/prospects/${quote.contact.id}`);
        }}
      />
      <UnsavedGuard dirty={dirty} />
    </div>
  );
}
