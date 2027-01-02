"use client";

import { useState } from "react";
import Link from "next/link";
import type { OwedLine, Report, ReportGroup, ReportMoney, ReportSplit } from "@/lib/crm-types";
import { owedText, SPLITS } from "@/lib/report";
import { count, money } from "@/lib/trip";
import { cn } from "@/lib/utils";
import { CARD, H2, ROW } from "../apporteur/commission-parts";

const SHOWN = 4;
const LINES = 8;
const MORE = "inline-flex min-h-8 cursor-pointer items-center rounded-sm text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:min-h-11";
/** One scale of greys for the whole page: red is kept for what is late. */
export const SHADE = { won: "bg-foreground", live: "bg-muted-foreground/60", lost: "bg-line" };
const COVER = "outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset";
const NOTHING = "border-t border-line px-4 py-9 text-center text-sm text-muted-foreground";

export function Pill({ on, className, ...props }: { on: boolean } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(
        "inline-flex h-8 cursor-pointer items-center rounded-full border px-3 text-[13px] whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2 max-lg:h-11",
        on ? "border-foreground bg-foreground font-medium text-background" : "border-line bg-card text-muted-foreground hover:bg-sunken hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** Where the sales, or an apporteur's requests, come from. Each line opens on the people behind it. */
export function SplitCard({ groups, split, splits, admin, sold, onSplit, onOpen }: {
  groups: ReportGroup[]; split: ReportSplit; splits: typeof SPLITS; admin: boolean; /** How many trips were sold: the lines can count one twice. */ sold: number; onSplit: (s: ReportSplit) => void; onOpen: (key: string) => void;
}) {
  const [whole, setWhole] = useState<ReportSplit | null>(null);
  const agency = split === "partner";
  // One line too many is shown rather than hidden behind a button.
  const long = groups.length > LINES + 1;
  const all = !long || whole === split;
  const size = (g: ReportGroup) => (admin ? g.cents ?? 0 : g.requests);
  const most = Math.max(1, ...groups.map(size));
  const twice = agency && groups.reduce((n, g) => n + (g.trips ?? 0), 0) > sold;
  const cols = agency ? "sm:grid-cols-[minmax(0,1fr)_7rem_7rem]" : admin ? "sm:grid-cols-[minmax(0,1fr)_5.5rem_8rem_7rem]" : "sm:grid-cols-[minmax(0,1fr)_5.5rem_8rem]";
  const small = "max-sm:text-[13px] max-sm:text-muted-foreground";

  return (
    <section data-tour="ventes" className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
        <h2 className={H2}>{admin ? "D'où viennent les ventes" : "D'où viennent vos demandes"}</h2>
        <div role="group" aria-label="Classer par" className="flex flex-wrap gap-1.5">
          {splits.map((s) => <Pill key={s.key} on={s.key === split} onClick={() => onSplit(s.key)}>{s.label}</Pill>)}
        </div>
      </div>
      {groups.length === 0 ? <p className={NOTHING}>Rien sur cette période.</p> : (
        <>
          <div aria-hidden className={cn("hidden gap-x-3 border-t border-line bg-sunken px-4 py-2 text-[10.5px] font-semibold tracking-[0.12em] text-muted-foreground uppercase sm:grid [&>:not(:first-child)]:text-right", cols)}>
            <span>{SPLITS.find((s) => s.key === split)!.label}</span>
            {agency ? <span>Voyages</span> : <><span>Demandes</span><span>Devenues ventes</span></>}
            {admin && <span>Vendu</span>}
          </div>
          <ul>
            {(all ? groups : groups.slice(0, LINES)).map((g) => (
              <li key={g.key} className={cn(ROW, "relative grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 pb-4 tabular-nums hover:bg-sunken/60", cols)}>
                <button type="button" aria-haspopup="dialog" onClick={() => onOpen(g.key)} className={cn("min-w-0 cursor-pointer text-left font-medium break-words", COVER)}>{g.label}</button>
                {agency
                  ? <span className={cn("max-sm:col-start-1 max-sm:row-start-2 sm:text-right", small)}>{g.trips}<span className="sm:sr-only"> voyage{(g.trips ?? 0) > 1 && "s"}</span></span>
                  : (
                    <>
                      <span className={cn("max-sm:col-start-1 max-sm:row-start-2 sm:text-right", small)}>{g.requests}<span className="sm:sr-only"> demande{g.requests > 1 && "s"}</span></span>
                      <span className={cn("text-right max-sm:col-start-2 max-sm:row-start-2", small)}>{g.requests ? `${g.won} sur ${g.requests}` : "—"}<span className="sm:sr-only">{g.requests > 0 && ` vendue${g.won > 1 ? "s" : ""}`}</span></span>
                    </>
                  )}
                {admin && <span className="text-right font-semibold">{money(g.cents ?? 0)}</span>}
                <i aria-hidden className="absolute bottom-1.5 left-4 h-[3px] rounded-full bg-foreground" style={{ width: `calc((100% - 2rem) * ${size(g) / most})` }} />
              </li>
            ))}
          </ul>
          {long && <p className="border-t border-line px-4 py-2"><button type="button" aria-expanded={all} onClick={() => setWhole(all ? null : split)} className={MORE}>{all ? "Voir moins" : `Voir les ${groups.length - LINES} autres`}</button></p>}
          {twice && <p className="border-t border-line px-4 py-2.5 text-[13px] text-muted-foreground">Un voyage lié à deux agences compte dans les deux lignes.</p>}
        </>
      )}
    </section>
  );
}

export function OwedRow({ l }: { l: OwedLine }) {
  return (
    <li className={cn(ROW, "relative flex items-start justify-between gap-3 hover:bg-sunken/60")}>
      <span className="min-w-0">
        <Link href={`/admin/crm/dossiers/${l.id}`} className={cn("font-medium", COVER)}>{l.client}</Link>
        <span className="block text-[13px] text-pretty text-muted-foreground tabular-nums">{l.destination ?? "Destination à préciser"} · <span className={cn(l.late && "font-semibold text-destructive")}>{owedText(l)}</span></span>
      </span>
      <span className="shrink-0 font-semibold tabular-nums">{money(l.amount_cents)}</span>
    </li>
  );
}

export function OwedCard({ owed, onAll }: { owed: ReportMoney["owed"]; onAll: () => void }) {
  return (
    <section className={CARD}>
      <div className="flex items-center justify-between px-4 py-3"><h2 className={H2}>À encaisser</h2><span className="text-[13px] text-muted-foreground">Aujourd&apos;hui</span></div>
      {owed.lines.length === 0 ? <p className={NOTHING}>Tous les voyages sont payés.</p> : <ul>{owed.lines.slice(0, SHOWN).map((l) => <OwedRow key={l.id} l={l} />)}</ul>}
      {owed.lines.length > SHOWN && (
        <p className="border-t border-line px-4 py-2">
          <button type="button" aria-haspopup="dialog" onClick={onAll} className={MORE}>Voir les {owed.lines.length} dossiers</button>
        </p>
      )}
    </section>
  );
}

/** What became of the requests received. */
export function OutcomeCard({ r }: { r: Report["requests"] }) {
  const parts = [["won", "Vendues"], ["live", "En cours"], ["lost", "Perdues"]] as const;
  return (
    <section className={CARD}>
      <h2 className={cn(H2, "px-4 py-3")}>{r.total ? `${count(r.total, "demande")} reçue${r.total > 1 ? "s" : ""}` : "Demandes reçues"}</h2>
      {r.total === 0 ? <p className={NOTHING}>Aucune demande sur cette période.</p> : (
        <div className="px-4 pb-3 text-sm tabular-nums">
          <div aria-hidden className="mb-2 flex h-3.5 gap-0.5 overflow-hidden rounded-full">
            {parts.map(([k]) => r[k] > 0 && <i key={k} className={SHADE[k]} style={{ flex: r[k] }} />)}
          </div>
          <ul>
            {parts.map(([k, label], i) => (
              <li key={k} className={cn("flex justify-between gap-3 py-1.5", i > 0 && "border-t border-line")}>
                <span className="flex items-center gap-2"><i aria-hidden className={cn("size-[11px] rounded-[3px]", SHADE[k])} />{label}</span>
                <b className="font-semibold">{r[k]}</b>
              </li>
            ))}
            {r.reasons.map((x) => <li key={x.label} className="flex justify-between gap-3 border-t border-line py-1.5 pl-5 text-muted-foreground"><span className="min-w-0 break-words">{x.label}</span><span>{x.count}</span></li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
