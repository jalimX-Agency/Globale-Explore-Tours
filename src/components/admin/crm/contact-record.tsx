"use client";

import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { ArrowLeft, Mail, MessageCircle, Pencil, PencilLine, Phone, Plus } from "lucide-react";
import { frDate, SOURCES, STATE_LABEL, whatsappNumber, type ContactDetail } from "@/lib/crm-types";
import { keep, recall, useKept } from "@/lib/session-store";
import { openQuote } from "@/app/admin/(crm)/crm/devis/actions";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { ListLink } from "@/components/admin/list-link";
import { TOUCH } from "@/components/admin/editor/touch";
import { Chip } from "@/components/admin/ds/chip";
import { CopyButton } from "@/components/admin/ds/copy-button";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";
import { ComposeProvider, useCompose } from "./compose/compose";
import { DeleteDialog, useBulk } from "./delete-contacts";
import { LANGUAGES } from "./fields";
import { NewQuoteDialog } from "./quote/new-quote";
import { VersionDialog } from "./quote/quote-parts";
import { SoldTripDialog } from "./trip/new-trip";
import { AnonymousRecord } from "./record/anonymous-record";
import { HelpButton } from "@/components/admin/help/help";
import { AttributeDialog } from "./record/attribute-dialog";
import { ContactDialog } from "./record/contact-dialog";
import { More, RecordContext, type Asked, type RecordApi } from "./record/context";
import { AcceptDialog, LostDialog, RefuseDialog } from "./record/decision-dialogs";
import { Follow, isQuiet } from "./record/follow";
import { NoteDialog, RemindDialog, type Outcome } from "./record/note-dialog";
import { ActButton, NowCard } from "./record/now-card";
import { RecordDocuments } from "./record/documents";
import { isOpen, LATER, voyagesOf } from "./record/steps";
import { PreferencesDialog, PreferencesSection } from "./record/preferences";
import { PrivacyDialog } from "./record/privacy-dialog";
import { TagDialog } from "./tag/tag-dialog";
import { Tags } from "./tag/tags";
import { TaskDialog } from "./task/task-dialog";
import { Waiting } from "./record/waiting";
import { VoyageDialog } from "./record/voyage-dialog";
import { PastVoyages, VoyageCard } from "./record/voyages";
import { DeleteVoyage } from "./trip/delete-voyage";

const TABS = ["voyages", "suivi", "coordonnees"] as const;
type Tab = (typeof TABS)[number];
const LANGUAGE = Object.fromEntries(LANGUAGES.map((l) => [l.value, l.label]));
const callKey = (id: number) => `call:${id}|`;

type Props = { c: ContactDetail; erreur?: string; isAdmin: boolean };

export function ContactRecord(props: Props) {
  const { c } = props;
  if (c.anonymized_at) return <AnonymousRecord c={c} />;
  return (
    <ComposeProvider contactId={c.id} name={[c.first_name, c.last_name].filter(Boolean).join(" ")} enabled={!c.archived}>
      <Record {...props} />
    </ComposeProvider>
  );
}

function Copyable({ value, label }: { value: string; label: string }) {
  return (
    <button
      type="button"
      title="Copier"
      aria-label={`Copier ${label} : ${value}`}
      onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("Copié."), () => toast.error("Copie refusée par le navigateur."))}
      className="cursor-pointer rounded-sm text-left font-medium break-all underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-9"
    >
      {value}
    </button>
  );
}

/** The call just made: one tap says how it went. It waits for the person to come back from the phone. */
function CallQuestion({ c, onAnswer }: { c: ContactDetail; onAnswer: (outcome: Outcome, request?: number) => void }) {
  const waiting = useKept(callKey(c.id)) !== null;
  const whatsapp = useKept(`whatsapp:${c.id}|`) !== null; // one question at a time
  if (!waiting || whatsapp) return null;
  const answer = (outcome?: Outcome) => {
    const request = Number(recall(callKey(c.id))) || undefined;
    keep(callKey(c.id), null);
    if (outcome) onAnswer(outcome, request);
  };
  return (
    <div role="status" className="fixed inset-x-3 bottom-[max(5.5rem,calc(env(safe-area-inset-bottom)+5rem))] z-40 mx-auto flex max-w-fit flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-foreground px-4 py-3 text-sm text-background shadow-[var(--elevation-shadow-light-4)] max-sm:max-w-none lg:bottom-6">
      <span className="min-w-0 max-sm:basis-full">L&apos;appel avec {c.first_name || c.last_name} ?</span>
      <span className="flex gap-2 max-sm:w-full max-sm:[&>*]:flex-auto max-sm:[&>*]:px-2 max-sm:[&>*]:tracking-[0.04em]">
        <Button size="sm" variant="outline" className="border-transparent bg-background text-foreground hover:bg-background/85 hover:text-foreground max-lg:h-11" onClick={() => answer("abouti")}>Abouti</Button>
        <Button size="sm" variant="outline" className="border-white/40 text-background max-lg:h-11" onClick={() => answer("sans_reponse")}>Pas de réponse</Button>
        <Button size="sm" variant="ghost" className="text-background hover:bg-white/10 hover:text-background max-lg:h-11" onClick={() => answer()}>Rien à noter</Button>
      </span>
    </div>
  );
}

function Record({ c, erreur, isAdmin }: Props) {
  const router = useRouter();
  const compose = useCompose();
  const { active, past } = useMemo(() => voyagesOf(c), [c]);
  const requests = active.flatMap((v) => (v.request && isOpen(v.request) ? [v.request] : []));
  const [tab, setTab] = useState<Tab>("voyages");
  const [dialog, setDialog] = useState<{ asked: Asked; n: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [preparing, setPreparing] = useState<number | null>(null);
  const [, start] = useTransition();
  const back = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const addTask = useRef<HTMLButtonElement>(null);
  const tabsTop = useRef<HTMLDivElement>(null);
  const tabButtons = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const bulk = useBulk((action) => { if (action === "delete") router.push("/admin/crm/prospects"); });

  const name = [c.civility, c.first_name, c.last_name].filter(Boolean).join(" ");
  const wa = whatsappNumber(c.whatsapp) ?? whatsappNumber(c.phone);
  const [first] = active;
  const main = first?.step && first.step.rank < LATER ? first.step.main : undefined;

  const ask: RecordApi["ask"] = (asked, from) => {
    back.current = from ?? (document.activeElement as HTMLElement | null);
    setDialog((d) => ({ asked, n: (d?.n ?? 0) + 1 }));
    setOpen(true);
  };
  const close = () => setOpen(false);
  /** What comes next is written at the top of the page. */
  const done = () => { back.current = heading.current; close(); };
  const finalFocus = () => (back.current?.isConnected && back.current.offsetParent ? back.current : (heading.current ?? true));

  function prepare(request: number) {
    if (preparing) return;
    setPreparing(request);
    start(async () => {
      try {
        const res = await openQuote(request);
        if (res?.error) toast.error(res.error);
      } catch (e) {
        unstable_rethrow(e); // the quote opens with a redirect
        toast.error("Le CRM n'a pas répondu. Réessayez.");
      } finally {
        setPreparing(null);
      }
    });
  }

  const perform: RecordApi["perform"] = (act) => {
    switch (act.do) {
      case "call": return keep(callKey(c.id), String(act.request ?? 0));
      case "write": return compose.write(act.about, act.template);
      case "quote": return prepare(act.request);
      case "version": return ask({ kind: "version", quote: act.quote });
      case "accept": return ask({ kind: "accept", quote: act.quote, name: active.find((v) => v.request?.quotes?.[0]?.id === act.quote.id)?.name ?? act.quote.subject });
      case "note": return ask({ kind: "note", request: act.request });
      case "open": return router.push(act.href);
    }
  };

  function show(next: Tab, focus = false) {
    setTab(next);
    if (focus) tabButtons.current[next]?.focus({ preventScroll: true });
    // Already scrolled past the tabs: the new content starts at its beginning.
    const top = tabsTop.current?.getBoundingClientRect().top ?? 0;
    if (tabsTop.current?.offsetParent && top < 56) requestAnimationFrame(() => window.scrollTo({ top: window.scrollY + top - 56 }));
  }

  function goTo(key: string) {
    flushSync(() => setTab("voyages")); // on a phone the trip is only there once its tab is open
    const card = document.getElementById(`voyage-${key}`);
    card?.scrollIntoView({ block: "start" });
    card?.focus({ preventScroll: true });
  }

  const details = [
    { label: "Téléphone", value: c.phone, copy: true },
    { label: "WhatsApp", value: c.whatsapp !== c.phone ? c.whatsapp : null, copy: true },
    { label: "Email", value: c.email, copy: true },
    { label: "Adresse", value: c.address },
    { label: "Pays", value: c.country },
    { label: "Nationalité", value: c.nationality },
    { label: "Langue", value: LANGUAGE[c.language] ?? c.language },
    { label: "Venu par", value: SOURCES.find((s) => s.value === c.source)?.label ?? c.source },
    { label: "Offres et newsletter", value: c.opted_out === undefined ? null : c.opted_out ? `Refusées${c.opted_out_at ? ` le ${frDate(c.opted_out_at)}` : ""}` : "Acceptées" },
    { label: "Ajouté le", value: c.created_at ? frDate(c.created_at) : null },
  ].filter((d) => d.value) as { label: string; value: string; copy?: boolean }[];

  const panel = (t: Tab) => cn("scroll-mt-32", tab !== t && "max-lg:hidden");
  const heads = { voyages: "Voyages", suivi: "Suivi", coordonnees: "Coordonnées" };
  const counts = { voyages: active.length + past.length, suivi: c.history.filter((h) => !isQuiet(h)).length + (c.tasks?.length ?? 0), coordonnees: 0 };
  const h2 = "font-display text-lg font-medium";
  const tool = cn(buttonVariants({ variant: "outline" }), "max-lg:h-11 max-lg:flex-auto max-sm:px-2 max-sm:tracking-[0.05em] max-[389px]:[&_svg]:hidden");
  const asked = dialog?.asked;
  const box = { open, onClose: close, finalFocus };

  return (
    <RecordContext value={{ c, isAdmin, ask, perform, preparing }}>
      <div className={cn(TOUCH, "max-lg:flex max-lg:min-h-[calc(100dvh-6rem)] max-lg:flex-col")}>
        <div className="max-lg:hidden">
          <AdminBreadcrumb items={[{ label: "CRM", href: "/admin/crm" }, { label: "Prospects & clients", href: "/admin/crm/prospects" }, { label: name }]} />
        </div>
        <ListLink href="/admin/crm/prospects" className="-mt-3 inline-flex min-h-11 items-center gap-2 self-start text-sm text-muted-foreground hover:text-foreground lg:hidden">
          <ArrowLeft aria-hidden className="size-4" />
          Prospects & clients
        </ListLink>

        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 lg:mt-3">
          <div className="min-w-0">
            <div className="flex items-start gap-2.5">
            <h1 className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-[25px] leading-tight font-medium sm:text-[30px]">
              <span className="min-w-0 break-words">{name}</span>
              <Chip tone={c.state === "client" ? "money" : c.state === "prospect" ? "info" : "neutral"} className="font-sans">{STATE_LABEL[c.state]}</Chip>
              {c.opted_out && <Chip className="font-sans">Pas d&apos;offres</Chip>}
            </h1>
            <HelpButton className="mt-1.5" />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 text-sm tabular-nums">
              {c.phone && <Copyable value={c.phone} label="le téléphone" />}
              {c.email && <Copyable value={c.email} label="l'email" />}
              {!c.archived && (!c.phone || !c.email) && (
                <button type="button" onClick={() => ask({ kind: "contact", focus: c.phone ? "email" : "phone" })} className="cursor-pointer rounded-sm font-medium text-[var(--color-status-warning-text)] underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-9">
                  {c.phone ? "Ajouter un email" : "Ajouter un téléphone"}
                </button>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <Tags tags={c.tags} />
              {!c.archived && <button type="button" onClick={() => ask({ kind: "tags" })} className="cursor-pointer rounded-sm text-[13px] text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11">{c.tags?.length ? "Modifier les étiquettes" : "Ajouter une étiquette"}</button>}
            </div>
          </div>
          <div data-tour="actions" className="flex gap-2 max-lg:w-full">
            {c.phone && <a href={`tel:${c.phone}`} className={tool} onClick={() => !c.archived && perform({ do: "call", request: requests[0]?.id })}><Phone aria-hidden />Appeler</a>}
            {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className={tool}><MessageCircle aria-hidden />WhatsApp</a>}
            {!c.archived && <Button variant="outline" className="max-lg:h-11 max-lg:flex-auto max-sm:px-2 max-sm:tracking-[0.05em] max-[389px]:[&_svg]:hidden" onClick={() => compose.write(undefined, "libre")}><Mail aria-hidden />Écrire</Button>}
            <More
              label="Autres actions sur la fiche"
              items={[
                { label: "Modifier les coordonnées", run: (from) => ask({ kind: "contact" }, from) },
                ...(isAdmin ? [
                  { label: "Données personnelles (RGPD)", run: (from: HTMLElement | null) => ask({ kind: "privacy" }, from) },
                  ...(c.archived ? [] : [{ label: "Archiver la fiche", run: () => bulk.run([c.id], "archive") }]),
                  "-" as const,
                  { label: "Supprimer définitivement", danger: true, run: (from: HTMLElement | null) => ask({ kind: "delete" }, from) },
                ] : []),
              ]}
            />
          </div>
        </header>

        {erreur && <div role="alert" className="mt-4 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{erreur}</div>}

        {c.erasure && <Waiting contactId={c.id} erasure={c.erasure} onErase={() => ask({ kind: "privacy", start: "erase" })} />}

        <div data-tour="maintenant" className="mt-4">
          {c.archived ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sunken px-4 py-3">
              <p ref={heading} tabIndex={-1} className="text-sm font-medium outline-none">Fiche archivée : absente des listes et du pipeline.</p>
              {isAdmin && <Button className="max-lg:h-11 max-sm:w-full" disabled={bulk.pending} onClick={() => bulk.run([c.id], "restore")}>Remettre dans les listes</Button>}
            </div>
          ) : <NowCard active={active} empty={active.length + past.length === 0} headingRef={heading} onGo={goTo} />}
        </div>

        {/* A phone shows one part at a time; a computer has room for the trips and the calls side by side. */}
        <div ref={tabsTop} className="mt-4 lg:hidden" />
        <div role="tablist" aria-label="Contenu de la fiche" className="sticky top-14 z-20 -mx-4 flex border-b border-line bg-background px-4 sm:-mx-6 sm:px-6 lg:hidden">
          {TABS.map((t, i) => (
            <button
              key={t}
              ref={(el) => { tabButtons.current[t] = el; }}
              type="button"
              role="tab"
              id={`onglet-${t}`}
              aria-controls={`partie-${t}`}
              aria-selected={tab === t}
              tabIndex={tab === t ? 0 : -1}
              onClick={() => show(t)}
              onKeyDown={(e) => {
                const move = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? 2 : 0;
                if (move) show(TABS[(i + move) % 3], true);
              }}
              className={cn("-mb-px flex min-h-12 flex-auto cursor-pointer items-center justify-center gap-1.5 border-b-[3px] px-1.5 text-sm outline-none focus-visible:bg-sunken", tab === t ? "border-foreground font-semibold" : "border-transparent font-medium text-muted-foreground")}
            >
              {heads[t]}
              {counts[t] > 0 && <span className="rounded-full bg-sunken px-1.5 text-xs text-foreground tabular-nums">{counts[t]}</span>}
            </button>
          ))}
        </div>

        <div className="grid items-start gap-x-7 max-lg:mt-4 max-lg:flex-1 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_380px]">
          <section id="partie-voyages" aria-labelledby="titre-voyages" className={cn(panel("voyages"), "space-y-3")}>
            <div className={cn("flex min-h-9 items-center justify-between gap-3", (c.archived || active.length + past.length === 0) && "max-lg:hidden")}>
              <h2 id="titre-voyages" className={cn(h2, "max-lg:sr-only")}>Voyages</h2>
              {!c.archived && active.length + past.length > 0 && <Button variant="ghost" className="ml-auto max-lg:h-11" onClick={() => ask({ kind: "voyage" })}><Plus aria-hidden />Nouveau voyage</Button>}
            </div>
            {active.map((v) => <VoyageCard key={v.key} v={v} top={v === first} />)}
            {active.length + past.length === 0 && <p className="text-sm text-muted-foreground">Aucun voyage pour l&apos;instant.</p>}
            <PastVoyages list={past} onReopened={() => heading.current?.focus()} />
            {c.documents && (c.documents.length > 0 || !c.archived) && <RecordDocuments documents={c.documents} waitingQuote={active.find((v) => v.request && !v.trip && v.request.quotes?.length)?.name ?? null} />}
          </section>

          <div>
            <section id="partie-suivi" aria-labelledby="titre-suivi" className={panel("suivi")}>
              <div className={cn("mb-3 flex min-h-9 items-center justify-between gap-3", c.archived && "max-lg:hidden")}>
                <h2 id="titre-suivi" className={cn(h2, "max-lg:sr-only")}>Suivi</h2>
                {!c.archived && <Button ref={addTask} variant="ghost" className="ml-auto max-lg:h-11" aria-label="Ajouter une tâche" onClick={() => ask({ kind: "task" })}><Plus aria-hidden />Tâche</Button>}
              </div>
              <Follow several={active.length + past.length > 1} onTasksDone={() => addTask.current?.focus({ preventScroll: true })} />
            </section>
            <section id="partie-coordonnees" aria-labelledby="titre-coordonnees" className={cn(panel("coordonnees"), "lg:mt-6 lg:border-t lg:border-line lg:pt-4")}>
              <PreferencesSection headingClass={h2} />
              <div className="mt-6 mb-1 border-t border-line pt-4 flex items-center justify-between gap-3">
                <h2 id="titre-coordonnees" className={h2}>Coordonnées</h2>
                <Button variant="ghost" className="ml-auto max-lg:h-11" onClick={() => ask({ kind: "contact" })}><Pencil aria-hidden />Modifier</Button>
              </div>
              <dl className="divide-y divide-line text-sm">
                {details.map((d) => (
                  <div key={d.label} className="flex min-h-10 items-center justify-between gap-4 py-1 max-lg:min-h-11">
                    <dt className="shrink-0 text-muted-foreground">{d.label}</dt>
                    <dd className="flex min-w-0 items-center gap-1 text-right font-medium">
                      <span className="min-w-0 break-words whitespace-pre-line">{d.value}</span>
                      {d.copy && <CopyButton value={d.value} label={d.label} />}
                    </dd>
                  </div>
                ))}
                {c.brought_by && (
                  <div className="flex min-h-10 items-center justify-between gap-4 py-1 max-lg:min-h-11">
                    <dt className="shrink-0 text-muted-foreground">Apporteur</dt>
                    <dd className="flex min-w-0 items-center gap-3 text-right font-medium">
                      {c.brought_by.now
                        ? <Link href={`/admin/crm/apporteurs/${c.brought_by.now.id}`} className="min-w-0 break-words underline underline-offset-4">{c.brought_by.now.name}{!c.brought_by.now.active && " (désactivé)"}</Link>
                        : <span className="font-normal text-muted-foreground">Aucun</span>}
                      <Button variant="outline" size="sm" className="max-lg:h-11" aria-label={c.brought_by.now ? "Changer d'apporteur" : "Choisir un apporteur"} onClick={() => ask({ kind: "attribute" })}>{c.brought_by.now ? "Changer" : "Choisir"}</Button>
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          </div>
        </div>

        {!c.archived && first && (
          <div className="sticky bottom-0 z-20 -mx-4 mt-6 -mb-5 flex gap-2 border-t border-line bg-card px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:hidden">
            <Button variant={main ? "outline" : "default"} className="h-11 flex-1 px-3" onClick={() => ask({ kind: "note" })}><PencilLine aria-hidden />Noter</Button>
            {main && <ActButton action={main} variant="accent" className="flex-[2.5] px-3 max-sm:tracking-[0.05em]" />}
          </div>
        )}
      </div>

      <CallQuestion c={c} onAnswer={(outcome, request) => ask({ kind: "note", outcome, request }, heading.current)} />

      {asked?.kind === "note" && <NoteDialog key={dialog!.n} {...box} contactId={c.id} requests={requests} outcome={asked.outcome} request={asked.request} onSaved={done} />}
      {asked?.kind === "remind" && <RemindDialog key={dialog!.n} {...box} request={asked.request} />}
      {asked?.kind === "edit" && <VoyageDialog key={dialog!.n} {...box} contactId={c.id} request={asked.request} onSaved={close} />}
      {asked?.kind === "voyage" && <VoyageDialog key={dialog!.n} {...box} contactId={c.id} preferences={c.preferences} onSaved={done} />}
      {asked?.kind === "tags" && <TagDialog key={dialog!.n} {...box} people={[{ id: c.id, name: c.first_name || name, tags: c.tags }]} isAdmin={isAdmin} onSaved={close} />}
      {asked?.kind === "preferences" && <PreferencesDialog key={dialog!.n} {...box} contactId={c.id} name={c.first_name || name} preferences={c.preferences ?? null} />}
      {asked?.kind === "task" && <TaskDialog key={dialog!.n} {...box} task={asked.task} client={{ id: c.id, name: [c.first_name, c.last_name].filter(Boolean).join(" ") }} team={c.team} />}
      {asked?.kind === "contact" && <ContactDialog key={dialog!.n} {...box} c={c} focus={asked.focus} />}
      {asked?.kind === "privacy" && <PrivacyDialog key={dialog!.n} {...box} c={c} start={asked.start} />}
      {asked?.kind === "attribute" && c.brought_by && <AttributeDialog key={dialog!.n} {...box} contactId={c.id} by={c.brought_by} />}
      {asked?.kind === "lost" && <LostDialog key={dialog!.n} {...box} request={asked.request} onSaved={done} />}
      {asked?.kind === "accept" && <AcceptDialog key={dialog!.n} {...box} quote={asked.quote} name={asked.name} onSaved={done} />}
      {asked?.kind === "refuse" && <RefuseDialog key={dialog!.n} {...box} quote={asked.quote} onSaved={done} />}
      {asked?.kind === "version" && <VersionDialog key={dialog!.n} quote={asked.quote} {...box} />}
      {asked?.kind === "erase" && (
        <DeleteVoyage key={dialog!.n} {...box} onDone={() => { done(); router.refresh(); }} v={{
          name: asked.voyage.name, client: name, request_id: asked.voyage.request?.id,
          trip: asked.voyage.trip && { ...asked.voyage.trip, cancelled: asked.voyage.trip.status === "annule" },
          quotes: (asked.voyage.request?.quotes ?? []).map((q) => ({ reference: q.reference, sent: q.status !== "brouillon" })),
        }} />
      )}
      {asked?.kind === "quote" && <NewQuoteDialog key={dialog!.n} open={open} onClose={close} opener={back} client={{ id: c.id, name, reach: c.email ?? c.phone }} />}
      {asked?.kind === "sold" && <SoldTripDialog key={dialog!.n} open={open} onClose={close} opener={back} client={{ id: c.id, name, reach: c.email ?? c.phone, returning: false, trips: [{ request_id: asked.request.id, destination: asked.request.destination, quote: null }] }} />}
      {asked?.kind === "delete" && <DeleteDialog key={dialog!.n} open={open} onOpenChange={setOpen} people={[{ id: c.id, name }]} archived onConfirm={(action) => bulk.run([c.id], action)} />}
    </RecordContext>
  );
}
