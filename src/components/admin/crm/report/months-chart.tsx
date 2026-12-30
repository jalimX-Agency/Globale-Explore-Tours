"use client";

import { useState } from "react";
import type { ReportMoney } from "@/lib/crm-types";
import { monthName, monthShort } from "@/lib/report";
import { money } from "@/lib/trip";
import { cn } from "@/lib/utils";
import { CARD, H2 } from "../apporteur/commission-parts";
import { SHADE } from "./report-cards";

/** What came in, month by month. A month is a button: the page then shows only that month. */
export function MonthsChart({ months, chosen, busy, onChoose }: { months: ReportMoney["months"]; chosen: string | null; busy: boolean; onChoose: (month: string) => void }) {
  const [over, setOver] = useState<string | null>(null);
  const most = Math.max(...months.flatMap((m) => [m.sold_cents, m.received_cents]));
  const shown = months.find((m) => m.month === (over ?? chosen));
  const height = (cents: number) => ({ height: `${Math.max(0, cents / most) * 100}%` });

  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pt-3">
        <h2 className={H2}>Mois par mois</h2>
        {most > 0 && (
          <p aria-hidden className="flex gap-4 text-[13px]">
            <span className="flex items-center gap-1.5"><i className={cn("size-3 rounded-[3px]", SHADE.won)} />Vendu</span>
            <span className="flex items-center gap-1.5"><i className={cn("size-3 rounded-[3px]", SHADE.live)} />Encaissé</span>
          </p>
        )}
      </div>
      {most <= 0 ? <p className="px-4 py-9 text-center text-sm text-muted-foreground">Aucune vente ni paiement sur cette période.</p> : (
        <>
          <div className="flex h-48 items-stretch px-1.5 pt-1 sm:h-56 sm:px-3" onMouseLeave={() => setOver(null)}>
            {months.map((m) => (
              <button
                key={m.month}
                type="button"
                aria-pressed={chosen === m.month}
                aria-label={`${monthName(m.month)} : vendu ${money(m.sold_cents)}, encaissé ${money(m.received_cents)}`}
                onClick={() => !busy && onChoose(m.month)}
                onMouseEnter={() => setOver(m.month)}
                onFocus={() => setOver(m.month)}
                onBlur={() => setOver(null)}
                className="flex min-w-0 flex-1 cursor-pointer flex-col rounded-md px-px pt-2 pb-1 outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-accent aria-pressed:bg-sunken aria-pressed:font-semibold"
              >
                <span className={cn("flex flex-1 items-end justify-center gap-px border-b border-line-strong sm:gap-[3px]", !m.inside && "opacity-30")}>
                  <span className={cn("w-[38%] max-w-6 rounded-t-[3px]", SHADE.won)} style={height(m.sold_cents)} />
                  <span className={cn("w-[38%] max-w-6 rounded-t-[3px]", SHADE.live)} style={height(m.received_cents)} />
                </span>
                <span className={cn("pt-1.5 text-xs", chosen !== m.month && "text-muted-foreground")}>
                  <span className="lg:hidden">{monthShort(m.month)[0]}</span>
                  <span className="max-lg:hidden">{months.length > 12 ? monthShort(m.month).slice(0, 3) : monthShort(m.month)}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="flex min-h-11 flex-wrap items-center gap-x-1.5 px-4 pb-2 text-sm tabular-nums">
            {shown
              ? <><b className="font-semibold">{monthName(shown.month)}</b><span>· Vendu {money(shown.sold_cents)} · Encaissé {money(shown.received_cents)}</span></>
              : <span className="text-[13px] text-muted-foreground">Choisissez un mois pour ne voir que lui.</span>}
            {chosen && <button type="button" onClick={() => onChoose(chosen)} className="inline-flex cursor-pointer items-center rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:min-h-11 sm:ml-1">Revenir à toute la période</button>}
          </div>
        </>
      )}
    </section>
  );
}
