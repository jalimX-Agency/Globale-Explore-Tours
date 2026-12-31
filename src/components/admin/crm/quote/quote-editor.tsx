"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Send } from "lucide-react";
import { euros, type Product, type QuoteDetail } from "@/lib/crm-types";
import { sameName } from "@/lib/product";
import { addDays, quoteSchedule, quoteTotal, today } from "@/lib/quote";
import { saveQuote, type QuoteValues } from "@/app/admin/(crm)/crm/devis/actions";
import { UnsavedGuard } from "@/components/admin/editor/unsaved-guard";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { Label } from "../inline-editor";
import { ProductDialog } from "../product/product-dialog";
import { fromSite, ProductPicker, type Picked } from "../product/product-picker";
import { loadSiteTrips } from "../product/use-site-trips";
import { cents, MAX_LINES, priceText, QuoteLines, toLine, type LineDraft } from "./quote-lines";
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

/** One message for the lines just added: only the last addition can be undone. */
const ADDED = "lignes-ajoutees";

/** Where a line stood; those that were not there yet go last. */
const order = (d: Draft, l: LineDraft) => { const i = d.lines.findIndex((x) => x.key === l.key); return i < 0 ? d.lines.length : i; };

/** Puts what was picked in the draft. The lines a new quote comes with, still without a price, give way to the real ones. */
function withPicked(d: Draft, picked: Picked[], destination: string | null, keyOf: (p: Picked) => string): Draft {
  const added = picked.map((p): LineDraft => ({ key: keyOf(p), label: p.name.slice(0, 255), quantity: String(p.quantity), price: priceText(p.price_cents ?? 0), vat_rate: p.vat_rate }));
  const stay = picked.find((p) => p.stay);
  const waiting = [...added];
  const takesPlace = (l: LineDraft): LineDraft[] => {
    if (cents(l.price) !== 0) return [l];
    if (!l.label.trim()) return [];
    const i = waiting.findIndex((a) => {
      const p = picked[added.indexOf(a)];
      return sameName(l.label, a.label) || (sameName(l.label, "Séjour") && p.stay) || (sameName(l.label, "Assurance voyage") && /^assurance/i.test(a.label));
    });
    return i < 0 ? [l] : waiting.splice(i, 1);
  };
  const lines = d.lines.flatMap(takesPlace);
  return {
    ...d,
    lines: [...lines, ...waiting],
    subject: stay && (!d.subject.trim() || (destination && d.subject.trim() === `Séjour : ${destination}`)) ? stay.name : d.subject,
    to: stay?.days && d.from && !d.to ? addDays(d.from, stay.days - 1) : d.to,
  };
}

/** `products`: null when the CRM did not give them. `trip`: a trip of the website this quote was opened for. */
export function QuoteEditor({ quote, signature, canDelete, products, admin, trip }: { quote: QuoteDetail; signature: string; canDelete: boolean; products: Product[] | null; admin: boolean; trip?: string }) {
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
  const [picking, setPicking] = useState({ n: 0, open: false });
  const [fresh, setFresh] = useState<string[]>([]);
  const [keeping, setKeeping] = useState<{ n: number; open: boolean; line?: LineDraft }>({ n: 0, open: false });
  const added = useRef(false);
  // Trips of the website already have their list: no need to keep them again.
  const [fromWebsite, setFromWebsite] = useState<string[]>([]);

  const { phone, email, address, country } = current.contact;
  const missing = [!phone && "téléphone", !email && "email", !address && "adresse", !country && "pays"].filter(Boolean);
  const values = toValues(d);
  const dirty = JSON.stringify(values) !== kept;
  const total = quoteTotal(values.lines);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setD((p) => ({ ...p, [key]: value }));
    if (key in errors) setErrors((p) => ({ ...p, [key]: undefined, ...(key === "lines" ? { lineKey: undefined } : {}) }));
  }

  const travelers = between(d.travelers, 200);
  const focusOn = (id: string) => requestAnimationFrame(() => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  });

  function addPicked(picked: Picked[]) {
    const keys = new Map(picked.map((p) => [p.key, crypto.randomUUID()]));
    const before = d;
    const after = withPicked(d, picked, quote.destination, (p) => keys.get(p.key)!);
    const ids = [...keys.values()];
    setFromWebsite((n) => [...n, ...picked.filter((p) => p.key.startsWith("s")).map((p) => p.name)]);
    const toPrice = picked.find((p) => p.price_cents === null);
    added.current = true; // the picker leaves the focus to the new line
    flushSync(() => {
      setD(after);
      setErrors((p) => ({ ...p, lines: undefined, lineKey: undefined, ...(after.subject !== before.subject ? { subject: undefined } : {}), ...(after.to !== before.to ? { to: undefined } : {}) }));
      setFresh(ids);
      setTab("saisie");
      setPicking((p) => ({ ...p, open: false }));
    });
    focusOn(toPrice ? `prix-${keys.get(toPrice.key)}` : `quantite-${ids[ids.length - 1]}`);
    toast.success(`${ids.length > 1 ? `${ids.length} lignes ajoutées` : "1 ligne ajoutée"}.${toPrice ? " Saisissez le prix." : ""}`, {
      id: ADDED,
      duration: 8000,
      // Only what was added goes back: anything typed since then stays.
      action: { label: "Défaire", onClick: () => {
        const gone = before.lines.filter((l) => !after.lines.some((x) => x.key === l.key));
        setFresh([]);
        setD((p) => ({
          ...p,
          lines: [...p.lines.filter((l) => !ids.includes(l.key)), ...gone].sort((a, b) => order(before, a) - order(before, b)),
          subject: p.subject === after.subject ? before.subject : p.subject,
          to: p.to === after.to ? before.to : p.to,
        }));
      } },
    });
  }

  // Opened from a trip of the website: it goes in as if it had just been picked, once.
  const asked = useRef(trip);
  const put = useRef(addPicked);
  useEffect(() => { put.current = addPicked; });
  useEffect(() => {
    const id = asked.current;
    if (!id) return;
    asked.current = undefined;
    window.history.replaceState(null, "", window.location.pathname);
    loadSiteTrips().then((all) => {
      const t = all.find((x) => x.id === id);
      // The client already had this draft, with the trip in it.
      if (t && quote.lines.some((l) => sameName(l.label, t.name))) toast.info("Ce voyage est déjà dans ce devis.");
      else if (t) put.current([fromSite(t, between(String(quote.travelers_count ?? 1), 200))]);
      else toast.warning("Ce voyage n'est plus sur le site. Écrivez la ligne à la main.");
    }, () => toast.warning("Le site n'a pas répondu : ajoutez le voyage depuis les produits."));
  }, [quote]);

  function addFree(name: string) {
    const key = crypto.randomUUID();
    added.current = true;
    flushSync(() => {
      set("lines", [...d.lines.filter((l) => l.label.trim() || cents(l.price) !== 0), { key, label: name.slice(0, 255), quantity: "1", price: "", vat_rate: 0 }]);
      setFresh([key]);
      setPicking((p) => ({ ...p, open: false }));
    });
    focusOn(`prix-${key}`);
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
          <QuoteLines
            lines={d.lines}
            onChange={(lines) => set("lines", lines)}
            onPick={() => { toast.dismiss(ADDED); /* it would cover the search */ added.current = false; setPicking((p) => ({ n: p.n + 1, open: true })); }}
            onKeep={(line) => setKeeping((k) => ({ n: k.n + 1, open: true, line }))}
            canKeep={(l) => admin && !!products && !!l.label.trim() && (cents(l.price) ?? 0) > 0 && !fresh.includes(l.key) && !products.some((p) => sameName(p.name, l.label)) && !sameName(d.subject, l.label) && !fromWebsite.some((n) => sameName(n, l.label))}
            fresh={fresh}
            error={errors.lines}
            errorKey={errors.lineKey}
          />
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

      <ProductPicker
        key={`p${picking.n}`}
        products={products}
        destination={quote.destination}
        travelers={travelers}
        room={MAX_LINES - d.lines.filter((l) => l.label.trim() || cents(l.price) !== 0).length}
        open={picking.open}
        onClose={() => setPicking((p) => ({ ...p, open: false }))}
        finalFocus={() => (added.current ? false : (document.getElementById("ajouter-produit") ?? true))}
        onAdd={addPicked}
        onFree={addFree}
      />
      <ProductDialog
        key={`k${keeping.n}`}
        start={keeping.line && {
          name: keeping.line.label.trim(),
          destination: quote.destination,
          price_cents: cents(keeping.line.price),
          vat_rate: keeping.line.vat_rate,
          unit: travelers > 1 && Number(keeping.line.quantity) === travelers ? "personne" : "voyage",
        }}
        open={keeping.open}
        onClose={() => setKeeping((k) => ({ ...k, open: false }))}
        finalFocus={() => document.getElementById(`ligne-${keeping.line?.key}`) ?? true}
        onSaved={() => setKeeping((k) => ({ ...k, open: false }))}
      />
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
