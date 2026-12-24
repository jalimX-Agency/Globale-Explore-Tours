"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FileText, Pencil, Plus } from "lucide-react";
import { CHANNELS, type QuoteClient, type QuoteTrip } from "@/lib/crm-types";
import { QUOTE_STATUS } from "@/lib/quote";
import { findQuoteClients, openQuote, startQuote, type NewQuoteInput } from "@/app/admin/(crm)/crm/devis/actions";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { DestinationInput } from "../destination-input";
import { Pills } from "../fields";
import { Label } from "../inline-editor";
import { Problem } from "./quote-parts";
import { useQuoteAction } from "./use-quote-action";

type Client = Pick<QuoteClient, "id" | "name" | "reach">;
type Fields = Record<"first_name" | "last_name" | "email" | "phone" | "country" | "destination", string>;
type Errors = Partial<Record<keyof Fields, string>>;
type Duplicate = { id: number; name: string; archived: boolean };
type Step = { at: "client" } | { at: "trip" } | { at: "destination"; client: Client } | { at: "new"; from: string };

const whatNext = (t: QuoteTrip) =>
  !t.quote ? "" : t.quote.status === "brouillon" ? "Continuer le brouillon" : `Voir le devis ${QUOTE_STATUS[t.quote.status].label.toLowerCase()}`;

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** What was typed in the search is the start of the new client's record. */
export function guess(text: string): Fields {
  const empty: Fields = { first_name: "", last_name: "", email: "", phone: "", country: "", destination: "" };
  const t = text.trim();
  if (t.includes("@")) return { ...empty, email: t };
  if (/\d/.test(t) && /^[\d\s+().-]+$/.test(t)) return { ...empty, phone: t };
  const words = t.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase()).split(/\s+/);
  return { ...empty, first_name: words.length > 1 ? words[0] : "", last_name: words.slice(words.length > 1 ? 1 : 0).join(" ") };
}

/** Up and Down move through the rows; Up on the first one goes back to the search. */
function moveInList(e: React.KeyboardEvent<HTMLElement>, search?: HTMLInputElement | null) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("li button")];
  const next = rows.indexOf(document.activeElement as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1);
  if (next >= rows.length) return;
  e.preventDefault();
  if (next < 0) search?.focus();
  else rows[next].focus();
}

const ROW = "grid min-h-14 w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3.5 py-2 text-left outline-none hover:bg-sunken focus-visible:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-inset disabled:opacity-60";

function Row({ title, detail, side, disabled, onPick }: { title: string; detail?: string; side?: string; disabled: boolean; onPick: () => void }) {
  return (
    <li>
      <button type="button" disabled={disabled} onClick={onPick} className={ROW}>
        <span className="min-w-0">
          <span className="block truncate font-medium">{title}</span>
          {detail && <span className="block truncate text-[13px] text-muted-foreground">{detail}</span>}
        </span>
        {side && <span className="text-[13px] font-medium">{side}</span>}
      </button>
    </li>
  );
}

function AddRow({ children, disabled, onPick }: { children: React.ReactNode; disabled: boolean; onPick: () => void }) {
  return (
    <li>
      <button type="button" disabled={disabled} onClick={onPick} className={cn(ROW, "flex bg-background")}>
        <Plus aria-hidden className="size-4 shrink-0" />
        <span className="truncate font-medium">{children}</span>
      </button>
    </li>
  );
}

export const LIST = "divide-y divide-line overflow-y-auto overscroll-contain rounded-lg border border-line";

/** Finds a client or starts a new one. Without `onTrip`, each client takes one line whatever trips they have. */
export function ClientStep({ initial, disabled, onTrip, onClient, onNew }: {
  initial: string;
  disabled: boolean;
  onTrip?: (t: QuoteTrip) => void;
  onClient: (c: QuoteClient, search: string) => void;
  onNew: (search: string) => void;
}) {
  const [search, setSearch] = useState(initial);
  const [found, setFound] = useState<{ q: string; data: QuoteClient[]; more: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const entered = useRef(false); // Enter was pressed before the answer to what is typed
  const q = search.trim();

  const enter = (data: QuoteClient[]) => {
    if (!q) return;
    if (data.length === 0) return onNew(search);
    const [only] = data;
    // Several people match, or one who may want this trip or another: the keyboard goes to the list, never to a guess.
    if (data.length > 1 || (onTrip && only.trips.length > 0)) return list.current?.querySelector<HTMLElement>("button")?.focus();
    onClient(only, search);
  };
  const answer = useRef(enter);
  useEffect(() => { answer.current = enter; });

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const res = await findQuoteClients(q);
        if (stale) return;
        flushSync(() => { setFound({ q, ...res }); setFailed(false); });
        if (entered.current) answer.current(res.data);
      } catch {
        if (!stale) setFailed(true);
      }
      entered.current = false;
    }, q ? 200 : 0);
    return () => { stale = true; clearTimeout(timer); };
  }, [q, attempt]);

  // Until the answer to what is typed arrives, only the names already matching it stay: never someone else under the finger.
  const fresh = found?.q === q;
  const words = plain(q).split(/\s+/);
  const rows = (found?.data ?? []).filter((c) => fresh || words.every((w) => plain(`${c.name} ${c.reach ?? ""}`).includes(w)));
  return (
    <div className="contents" onKeyDown={(e) => moveInList(e, input.current)}>
      <Input
        ref={input}
        autoFocus
        type="search"
        value={search}
        maxLength={100}
        autoComplete="off"
        placeholder="Nom, email ou téléphone"
        aria-label="Chercher un client"
        className="max-lg:h-11"
        onChange={(e) => { entered.current = false; setSearch(e.target.value); }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || disabled || e.nativeEvent.isComposing) return;
          e.preventDefault();
          if (found?.q === q) enter(found.data);
          else entered.current = true;
        }}
      />
      <p role="status" className="sr-only">{fresh && q ? `${rows.length} client${rows.length > 1 ? "s" : ""}` : ""}</p>
      {failed ? (
        <div className="grid h-72 place-content-center justify-items-center gap-3 rounded-lg border border-line p-4 text-center">
          <p role="alert">La liste des clients n&apos;a pas répondu.</p>
          <Button variant="outline" className="max-lg:h-11" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>Réessayer</Button>
        </div>
      ) : (
        <ul ref={list} aria-busy={!fresh} className={cn(LIST, "h-72")}>
          {!fresh && rows.length === 0 && [0, 1, 2, 3].map((i) => (
            <li key={i} aria-hidden className="flex h-14 flex-col justify-center gap-2 px-3.5">
              <span className="h-3 w-36 rounded bg-sunken" />
              <span className="h-2.5 w-24 rounded bg-sunken" />
            </li>
          ))}
          {rows.flatMap((c) => onTrip && c.trips.length > 0
            ? [
              ...c.trips.map((t) => <Row key={t.request_id} title={c.name} detail={t.destination ?? "Destination à préciser"} side={whatNext(t)} disabled={disabled} onPick={() => onTrip(t)} />),
              // Only once someone is searched for: under each of the 20 latest clients it would bury them.
              ...(q ? [<AddRow key={`o${c.id}`} disabled={disabled} onPick={() => onClient(c, search)}>Autre voyage pour {c.name}</AddRow>] : []),
            ]
            : [<Row key={`c${c.id}`} title={c.name} detail={!onTrip ? (c.reach ?? undefined) : c.returning ? "Nouveau voyage" : "Pas encore de voyage"} disabled={disabled} onPick={() => onClient(c, search)} />])}
          {fresh && <AddRow disabled={disabled} onPick={() => onNew(search)}>{q ? `Nouveau client « ${q} »` : "Nouveau client"}</AddRow>}
          {fresh && found.more && <li className="px-3.5 py-3 text-[13px] text-muted-foreground">Les 20 plus récents. Cherchez un nom pour les autres.</li>}
        </ul>
      )}
    </div>
  );
}

function Steps({ client, trips, action, onCancel }: { client?: Client; trips?: QuoteTrip[]; action: ReturnType<typeof useQuoteAction>; onCancel: () => void }) {
  const { run, pending, error, setError } = action;
  const [step, setStep] = useState<Step>(!client ? { at: "client" } : trips?.length ? { at: "trip" } : { at: "destination", client });
  const [search, setSearch] = useState("");
  const [f, setF] = useState<Fields>(() => guess(""));
  const [errors, setErrors] = useState<Errors>({});
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const form = useRef<HTMLFormElement>(null);

  function go(next: Step) {
    setError(null);
    setErrors({});
    setDuplicate(null);
    if (next.at === "new") setF(guess(next.from));
    if (next.at === "destination") setF(guess(""));
    setStep(next);
  }

  function set(key: keyof Fields, value: string) {
    setF((p) => ({ ...p, [key]: value }));
    setErrors((p) => ({ ...p, [key]: undefined, ...(key === "phone" ? { email: undefined } : {}) }));
    if (key !== "destination") { setDuplicate(null); setError(null); }
  }

  const start = (input: NewQuoteInput) => run(async () => {
    const source = String(new FormData(form.current!).get("source"));
    const res = await startQuote({ ...input, source });
    setDuplicate(res.duplicate ?? null);
    return res;
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (duplicate) return duplicate.archived ? undefined : startWithDuplicate();
    const v = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.trim()])) as Fields;
    const found: Errors = { destination: v.destination ? undefined : "Indiquez la destination." };
    if (step.at === "new") {
      if (!v.last_name) found.last_name = "Indiquez le nom.";
      if (!v.email && !v.phone) found.email = "Un email ou un téléphone.";
      else if (v.email && !/^\S+@\S+\.\S+$/.test(v.email)) found.email = "Cette adresse n'est pas complète.";
    }
    flushSync(() => setErrors(found));
    if (Object.values(found).some(Boolean)) return form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
    start(step.at === "destination" ? { contact_id: step.client.id, destination: v.destination } : v);
  }

  function startWithDuplicate() {
    const destination = f.destination.trim();
    if (duplicate && destination) return start({ contact_id: duplicate.id, destination });
    flushSync(() => setErrors({ destination: "Indiquez la destination." }));
    form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }

  const field = (key: keyof Fields, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <Label text={label}>
      <Input
        value={f[key]}
        maxLength={key === "phone" ? 40 : 255}
        autoComplete="off"
        className="max-lg:h-11"
        aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? `nd-${key}` : undefined}
        onChange={(e) => set(key, e.target.value)}
        {...props}
      />
      {errors[key] && <span id={`nd-${key}`} role="alert" className="text-[13px] text-destructive">{errors[key]}</span>}
    </Label>
  );

  const destination = (autoFocus = false) => (
    <Label text="Destination">
      <DestinationInput
        value={f.destination}
        onValueChange={(v) => set("destination", v)}
        autoFocus={autoFocus}
        placeholder="Choisir ou écrire"
        className="max-lg:h-11"
        aria-invalid={!!errors.destination}
        aria-describedby={errors.destination ? "nd-destination" : undefined}
      />
      {errors.destination && <span id="nd-destination" role="alert" className="text-[13px] text-destructive">{errors.destination}</span>}
    </Label>
  );

  if (step.at === "client" || step.at === "trip") {
    const openTrip = (t: QuoteTrip) => run(() => openQuote(t.request_id));
    return (
      <>
        <DialogTitle className="pr-10">{step.at === "client" ? "Pour quel client ?" : "Pour quel voyage ?"}</DialogTitle>
        {step.at === "client" ? (
          <ClientStep
            initial={search}
            disabled={pending}
            onTrip={openTrip}
            onClient={(c, s) => { setSearch(s); go({ at: "destination", client: c }); }}
            onNew={(s) => { setSearch(s); go({ at: "new", from: s }); }}
          />
        ) : (
          <ul className={cn(LIST, "max-h-72")} onKeyDown={(e) => moveInList(e)}>
            {trips?.map((t) => <Row key={t.request_id} title={t.destination ?? "Destination à préciser"} side={whatNext(t)} disabled={pending} onPick={() => openTrip(t)} />)}
            <AddRow disabled={pending} onPick={() => client && go({ at: "destination", client })}>Autre voyage</AddRow>
          </ul>
        )}
        <Problem>{error}</Problem>
        <DialogFooter className="sm:items-center">
          <p role="status" className="mr-auto text-[13px] text-muted-foreground">{pending ? "Préparation du devis…" : ""}</p>
          <Button variant="outline" disabled={pending} onClick={onCancel}>Annuler</Button>
        </DialogFooter>
      </>
    );
  }

  const back: Step | null = !client ? { at: "client" } : trips?.length ? { at: "trip" } : null;
  return (
    <form ref={form} noValidate onSubmit={submit} className="contents">
      <DialogTitle className="pr-10">{step.at === "new" ? "Nouveau client" : "Quel voyage ?"}</DialogTitle>
      {step.at === "destination" ? (
        <>
          <div className="flex items-center justify-between gap-3 rounded-lg bg-sunken px-3 py-2.5">
            <p className="min-w-0">
              <span className="block truncate font-medium">{step.client.name}</span>
              {step.client.reach && <span className="block truncate text-[13px] text-muted-foreground">{step.client.reach}</span>}
            </p>
            {!client && <Button variant="link" className="max-lg:h-11" disabled={pending} onClick={() => go({ at: "client" })}>Changer</Button>}
          </div>
          {destination(true)}
        </>
      ) : (
        <>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            {field("first_name", "Prénom", { autoFocus: !f.last_name })}
            {field("last_name", "Nom")}
            {field("email", "Email", { type: "email", autoFocus: !!f.last_name })}
            {field("phone", "Téléphone", { type: "tel" })}
          </div>
          <p className="-mt-1 text-[13px] text-muted-foreground">Un des deux suffit. L&apos;email servira à envoyer le devis.</p>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            {destination()}
            {field("country", "Pays du client", { maxLength: 100 })}
          </div>
        </>
      )}
      <Pills legend="Demandé par" name="source" options={CHANNELS} defaultValue="telephone" />
      <Problem>{duplicate && error ? `${error.replace(/\.$/, "")} (${duplicate.name}).` : error}</Problem>
      <DialogFooter>
        {back && <Button variant="ghost" className="sm:mr-auto" disabled={pending} onClick={() => go(back)}>Retour</Button>}
        {/* On a phone the cross already closes: two ways out are enough. */}
        <Button variant="outline" className={cn(back && "max-sm:hidden")} disabled={pending} onClick={onCancel}>Annuler</Button>
        {!duplicate ? (
          <Button type="submit" variant="accent" disabled={pending}>{pending ? "Préparation…" : "Préparer le devis"}</Button>
        ) : duplicate.archived ? (
          <Link href={`/admin/crm/prospects/${duplicate.id}`} className={cn(buttonVariants({ variant: "accent" }), "max-sm:h-11")}>Ouvrir la fiche archivée</Link>
        ) : (
          <Button variant="accent" disabled={pending} onClick={startWithDuplicate}>{pending ? "Préparation…" : "Utiliser sa fiche"}</Button>
        )}
      </DialogFooter>
    </form>
  );
}

function NewQuoteDialog({ open, onClose, opener, ...props }: { open: boolean; onClose: () => void; opener: React.RefObject<HTMLButtonElement | null>; client?: Client; trips?: QuoteTrip[] }) {
  const action = useQuoteAction();
  const close = () => {
    if (action.pending) return;
    action.setError(null);
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent finalFocus={opener} className={cn(phoneSheet, "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-lg")}>
        <Steps {...props} action={action} onCancel={close} />
      </DialogContent>
    </Dialog>
  );
}

/** "Nouveau devis": which client, which trip, then straight into the quote. */
export function NewQuoteButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button ref={button} variant="accent" className={cn("max-lg:h-11", className)} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Nouveau devis
      </Button>
      <NewQuoteDialog open={open} onClose={() => setOpen(false)} opener={button} />
    </>
  );
}

/** The quote, at the top of a client's record, whatever the record already holds. */
export function RecordQuoteButton({ client, trips, className }: { client: Client; trips: QuoteTrip[]; className?: string }) {
  const [asking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { run, pending, error } = useQuoteAction();
  const [trip] = trips;
  const quote = trips.length === 1 ? trip.quote : null;

  if (quote) {
    const draft = quote.status === "brouillon";
    return (
      <Link href={`/admin/crm/devis/${quote.id}`} className={cn(buttonVariants({ variant: draft ? "accent" : "outline" }), "max-lg:h-11", className)}>
        {draft ? <Pencil aria-hidden /> : <FileText aria-hidden />}
        {draft ? "Continuer le devis" : "Voir le devis"}
      </Link>
    );
  }
  return (
    <>
      <Button
        ref={button}
        variant="accent"
        className={cn("max-lg:h-11", className)}
        disabled={pending}
        onClick={() => (trips.length === 1 ? run(() => openQuote(trip.request_id)) : setAsking(true))}
      >
        <Plus aria-hidden />
        {pending ? "Préparation…" : "Préparer un devis"}
      </Button>
      {error && <div className="basis-full"><Problem>{error}</Problem></div>}
      <NewQuoteDialog open={asking} onClose={() => setAsking(false)} opener={button} client={client} trips={trips} />
    </>
  );
}
