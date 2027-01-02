"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { daysUntil, frDate, type TravelRequest } from "@/lib/crm-types";
import { count, money, todoText } from "@/lib/trip";
import { reopenRequest } from "@/app/admin/(crm)/crm/actions";
import { Chip } from "@/components/admin/ds/chip";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";
import { QuoteChip } from "../quote/quote-parts";
import { TripChip } from "../trip/trip-block";
import { More, useRecord, type Item } from "./context";
import { ActButton } from "./now-card";
import { dayRange, isOpen, LATER, longDay, quoteLine, tripRange, type Voyage } from "./steps";

const LINK = "cursor-pointer rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11";
const ROW = "border-t border-line px-4 py-3 sm:px-5";
const quoteHref = (id: number) => `/admin/crm/devis/${id}`;

/** What the client wrote. A long message shows its beginning. */
function Said({ text }: { text: string }) {
  const [whole, setWhole] = useState(false);
  const long = text.length > 320 || text.split("\n").length > 5;
  return (
    <div className="mt-2.5 rounded-lg bg-sunken px-3 py-2.5 text-sm">
      <p className={cn("break-words whitespace-pre-line", long && !whole && "line-clamp-4")}>{text}</p>
      {long && <button type="button" className={cn(LINK, "mt-1 text-[13px]")} aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? "Réduire" : "Lire tout"}</button>}
    </div>
  );
}

function RequestFacts({ r }: { r: TravelRequest }) {
  const { c, ask } = useRecord();
  const [q] = r.quotes ?? [];
  const quoted = !!q && q.status !== "brouillon"; // the quote says the rest
  const known = [
    r.travelers_count && count(r.travelers_count, "voyageur"),
    dayRange(r.desired_start, r.desired_end),
    r.budget_cents && !quoted && `budget ${money(r.budget_cents)}`,
  ].filter(Boolean).join(" · ");
  const missing = quoted ? [] : [!r.travelers_count && "voyageurs", !r.desired_start && "dates", !r.budget_cents && "budget"].filter(Boolean);
  return (
    <p className="mt-1 text-sm text-muted-foreground tabular-nums">
      {known}
      {missing.length > 0 && !c.archived && (
        <>
          {known && " · "}
          <button type="button" onClick={() => ask({ kind: "edit", request: r })} className={cn(LINK, "text-[var(--color-status-warning-text)]")}>à demander : {missing.join(", ")}</button>
        </>
      )}
    </p>
  );
}

/** One trip under way: what it is, its quote or its file, and the next call. */
export function VoyageCard({ v, top }: {
  v: Voyage;
  /** Its step is the one shown at the top of the page: its buttons are not repeated here. */
  top: boolean;
}) {
  const { c, ask, isAdmin } = useRecord();
  const { request: r, trip: t, step } = v;
  const open = !!r && isOpen(r);
  const live = !c.archived;
  const above = top && live ? [step?.main?.act.do, step?.other?.act.do] : [];
  const drafting = top && live && [step?.main, step?.other].some((a) => a?.act.do === "open" && a.act.href.includes("/devis/"));
  const [q, ...older] = (open && r.quotes) || [];
  const follow = open && r.next_follow_up_at ? daysUntil(r.next_follow_up_at) : null;
  const quoteId = t?.quote_id;

  const menu: Item[] = open ? [
    { label: "Modifier le voyage", run: (from) => ask({ kind: "edit", request: r }, from) },
    { label: "Changer le rappel", run: (from) => ask({ kind: "remind", request: r }, from) },
    ...(q?.status === "envoye" ? [{ label: "Le client refuse ce devis", run: (from: HTMLElement | null) => ask({ kind: "refuse", quote: q, name: v.name }, from) }] : [{ label: "Vendu sans devis", run: (from: HTMLElement | null) => ask({ kind: "sold", request: r }, from) }]),
    "-",
    { label: "Voyage perdu", danger: true, run: (from) => ask({ kind: "lost", request: r }, from) },
  ] : [];
  if (isAdmin) menu.push({ label: "Supprimer ce voyage", danger: true, run: (from) => ask({ kind: "erase", voyage: v }, from) });

  return (
    <article id={`voyage-${v.key}`} tabIndex={-1} aria-label={v.name} className="scroll-mt-32 rounded-xl border border-line bg-card outline-none focus-visible:ring-2 focus-visible:ring-brand-accent">
      <div className="p-4 sm:px-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-base leading-snug font-semibold">
              <span className="min-w-0 break-words">{v.name}</span>
              {open ? <Chip tone="info">{r.stage_label}</Chip> : <Chip tone="money">Vendu</Chip>}
            </h3>
            {open ? <RequestFacts r={r} /> : t && (
              <p className="mt-1 text-sm text-muted-foreground tabular-nums">{[t.travelers_count > 0 && count(t.travelers_count, "voyageur"), tripRange(t), money(t.total_cents)].filter(Boolean).join(" · ")}</p>
            )}
          </div>
          {live && menu.length > 0 && <More label={`Autres actions : ${v.name}`} items={menu} />}
        </div>
        {open && r.notes && <Said text={r.notes} />}
      </div>

      {t && (
        <div className={cn(ROW, "flex flex-wrap items-center justify-between gap-x-4 gap-y-3")}>
          <div className="min-w-0 text-sm">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold tabular-nums">Dossier {t.reference}</span><TripChip status={t.status} /></p>
            <p className={cn("mt-0.5 tabular-nums", t.todo.tone === "late" ? "text-destructive" : "text-muted-foreground")}>{todoText(t).title}</p>
          </div>
          <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
            {quoteId && <Link href={quoteHref(quoteId)} className={cn(buttonVariants({ variant: "ghost" }), "max-lg:h-11")}>Devis</Link>}
            {!(top && step?.main?.label === "Ouvrir le dossier") && <Link href={`/admin/crm/dossiers/${t.id}`} className={cn(buttonVariants({ variant: "outline" }), "max-lg:h-11")}>Ouvrir le dossier</Link>}
          </div>
        </div>
      )}

      {q ? (
        <div className={ROW}>
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <div className="min-w-0 text-sm tabular-nums">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold">Devis {q.reference}</span>{q.version > 1 && <span>version {q.version}</span>}{["refuse", "expire"].includes(q.status) && <QuoteChip status={q.status} />}</p>
              <p className="mt-0.5 text-muted-foreground">{quoteLine(q)}{r?.last_message && q.sent_at && Date.parse(r.last_message.at) >= Date.parse(q.sent_at) ? `. Relancé le ${frDate(r.last_message.at)}` : ""}</p>
            </div>
            <p className={cn("tabular-nums", q.status === "brouillon" && !q.total_cents ? "text-sm text-muted-foreground" : "text-lg leading-tight font-semibold")}>{q.status === "brouillon" && !q.total_cents ? "Prix à saisir" : money(q.total_cents)}</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 empty:hidden max-sm:[&_svg]:hidden max-sm:[&>*]:flex-auto max-sm:[&>*]:px-3 max-sm:[&>*]:tracking-[0.05em]">
            {q.status === "brouillon" ? !drafting && <Link href={quoteHref(q.id)} className={cn(buttonVariants({ variant: "outline" }), "max-lg:h-11")}>{live ? "Continuer le devis" : "Voir le devis"}</Link> : (
              <>
                <Link href={quoteHref(q.id)} className={cn(buttonVariants({ variant: "outline" }), "max-lg:h-11")}>Voir</Link>
                {live && !above.includes("version") && <ActButton action={{ label: q.status === "envoye" ? "Modifier" : "Nouvelle version", act: { do: "version", quote: q } }} />}
                {live && q.status === "envoye" && !above.includes("accept") && <ActButton action={{ label: "Le client accepte", act: { do: "accept", quote: q } }} />}
              </>
            )}
          </div>
          {older.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center gap-x-3 text-[13px] text-muted-foreground">
              Avant :{older.map((o) => <Link key={o.id} href={quoteHref(o.id)} className={cn(LINK, "inline-flex items-center tabular-nums")}>version {o.version}, {money(o.total_cents)}</Link>)}
            </p>
          )}
        </div>
      ) : open && live && !above.includes("quote") && (
        <div className={cn(ROW, "flex flex-wrap items-center justify-between gap-3")}>
          <p className="text-sm text-muted-foreground">Pas encore de devis.</p>
          <ActButton action={{ label: "Préparer un devis", act: { do: "quote", request: r.id } }} />
        </div>
      )}

      {open && live && !(top && step && step.rank < LATER) && (
        <div className={cn(ROW, "flex items-center justify-between gap-3 text-sm max-lg:py-1")}>
          <p className={cn("tabular-nums", (follow === null || follow <= 0) && "font-semibold", (follow === null || follow < 0) && "text-destructive")}>
            {follow === null ? "Rappel à planifier" : follow < 0 ? `À rappeler depuis ${count(-follow, "jour")}` : follow === 0 ? "À rappeler aujourd'hui" : `Rappel ${longDay(r.next_follow_up_at!)}`}
          </p>
          <button type="button" className={LINK} aria-label={`Changer le rappel : ${v.name}`} onClick={() => ask({ kind: "remind", request: r })}>Changer</button>
        </div>
      )}
    </article>
  );
}

/** Trips that are over take one line each. */
export function PastVoyages({ list, onReopened }: { list: Voyage[]; onReopened: () => void }) {
  const { c, ask, isAdmin } = useRecord();
  const [pending, start] = useTransition();
  const [opening, setOpening] = useState<number | null>(null);
  if (!list.length) return null;

  function reopen(id: number) {
    setOpening(id);
    start(async () => {
      try {
        const res = await reopenRequest(id);
        if (!res.ok) return void toast.error(res.error);
        toast.success("Voyage rouvert. Rappel demain à 9 h.");
        onReopened();
      } catch (e) {
        unstable_rethrow(e);
        toast.error("Le CRM n'a pas répondu. Réessayez.");
      }
    });
  }

  return (
    <section aria-labelledby="passes" className="pt-3">
      <h3 id="passes" className="eyebrow mb-2">Voyages passés</h3>
      <ul className="divide-y divide-line rounded-xl border border-line bg-card">
        {list.map((v) => {
          const { key, name, request: r, trip: t } = v;
          const lost = r?.stage === "perdu";
          const q = r?.quotes?.[0];
          const href = t ? `/admin/crm/dossiers/${t.id}` : q ? quoteHref(q.id) : null;
          const detail = lost ? r.lost_reason : t ? tripRange(t) : "";
          return (
            <li key={key} className="px-4 py-2.5 sm:px-5">
              <div className="grid min-h-9 grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-x-3 max-lg:min-h-11">
                <div className="min-w-0 text-sm">
                  {href ? <Link href={href} className="font-medium break-words underline-offset-4 hover:underline max-lg:inline-flex max-lg:min-h-8 max-lg:items-center">{name}</Link> : <p className="font-medium break-words">{name}</p>}
                  {detail && <p className="text-[13px] text-muted-foreground">{detail}</p>}
                </div>
                {lost ? <Chip tone="problem">Perdu</Chip> : t ? <TripChip status={t.status} /> : <Chip tone="money">Vendu</Chip>}
                {lost ? !c.archived && <Button variant="link" className="max-lg:h-11" disabled={pending} aria-label={`Rouvrir : ${name}`} onClick={() => reopen(r.id)}>{pending && opening === r.id ? "Réouverture…" : "Rouvrir"}</Button>
                  : t && <span className="text-sm font-medium tabular-nums">{money(t.total_cents)}</span>}
                {isAdmin && !c.archived && <span className="col-start-4"><More label={`Autres actions : ${name}`} items={[{ label: "Supprimer ce voyage", danger: true, run: (from) => ask({ kind: "erase", voyage: v }, from) }]} /></span>}
              </div>
              {lost && r.notes && (
                <details className="text-sm">
                  <summary className={cn(LINK, "inline-flex list-none items-center text-[13px]")}>Sa demande</summary>
                  <p className="mt-1 mb-1.5 rounded-lg bg-sunken px-3 py-2 break-words whitespace-pre-line">{r.notes}</p>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
