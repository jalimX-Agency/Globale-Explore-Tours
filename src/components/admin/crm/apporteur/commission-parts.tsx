import Link from "next/link";
import { ChevronDown } from "lucide-react";
import type { CommissionLine, CommissionTotals, Payout } from "@/lib/crm-types";
import { howText, whyText } from "@/lib/commission";
import { frDay } from "@/lib/quote";
import { count, METHODS, money } from "@/lib/trip";
import { cn } from "@/lib/utils";

// The blocks shared by a partner's record and by "Mes commissions".

export const CARD = "overflow-hidden rounded-xl border border-line bg-card";
export const H2 = "font-display text-lg font-medium";
export const ROW = "border-t border-line px-4 py-3";

export function CommissionTotalsRow({ t, mine = false }: { t: CommissionTotals; mine?: boolean }) {
  const tiles = [
    { label: t.due_cents < 0 ? "Versé en trop" : mine ? "À recevoir" : "À verser maintenant", value: Math.abs(t.due_cents), hint: t.due_cents < 0 ? "Se déduit du prochain versement" : t.due_cents === 0 ? "Rien pour le moment" : "Les clients ont tout payé" },
    { label: "À venir", value: t.upcoming_cents, hint: "Quand le client aura tout payé" },
    { label: `${mine ? "Reçu" : "Versé"} cette année`, value: t.paid_cents, hint: "Depuis janvier" },
  ];
  return (
    <dl data-tour="chiffres" className={cn(CARD, "grid sm:grid-cols-3")}>
      {tiles.map((x, i) => (
        <div key={x.label} className={cn("flex items-center justify-between gap-3 px-4 py-3 sm:block sm:px-5 sm:py-4", i > 0 && "border-line max-sm:border-t sm:border-l")}>
          <dt className="text-[13px] text-muted-foreground">{x.label}<span className="block text-xs sm:hidden">{x.hint}</span></dt>
          <dd className="font-display text-[22px] leading-tight font-medium tabular-nums sm:mt-1 sm:text-[28px]">
            {money(x.value)}
            <span className="block font-sans text-[13px] font-normal tracking-normal text-muted-foreground normal-case max-sm:hidden">{x.hint}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** One trip and what it brings. `box`: the tick, when lines can be chosen. */
export function CommissionRow({ l, box, ticked }: { l: CommissionLine; box?: React.ReactNode; ticked?: boolean }) {
  const how = howText(l);
  return (
    <li className={cn(ROW, "relative flex items-start gap-3", ticked ? "bg-sunken" : l.can_open && "hover:bg-sunken/60")}>
      {box && <span className="mt-1 flex">{box}</span>}
      <div className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] sm:items-center">
        <div className="min-w-0">
          {l.can_open
            ? <Link href={`/admin/crm/dossiers/${l.trip_id}`} className="font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{l.client}</Link>
            : <span className="font-medium">{l.client}</span>}
          <p className="truncate text-[13px] text-muted-foreground">{l.destination ?? "Destination à préciser"} · {l.reference}</p>
        </div>
        <p className="text-[13px] text-muted-foreground tabular-nums">{whyText(l)}{how && <span className="block">{how}</span>}</p>
      </div>
      <span className={cn("shrink-0 text-right font-semibold tabular-nums sm:min-w-24", l.amount_cents < 0 && "text-destructive")}>{money(l.amount_cents)}</span>
    </li>
  );
}

export function DueCard({ lines, title, empty }: { lines: CommissionLine[]; title: string; empty: string }) {
  return (
    <section className={CARD}>
      <h2 className={cn(H2, "px-4 py-3")}>{title}</h2>
      {lines.length ? <ul>{lines.map((l) => <CommissionRow key={l.trip_id} l={l} />)}</ul> : <p className="px-4 pb-4 text-sm text-muted-foreground">{empty}</p>}
    </section>
  );
}

export function UpcomingCard({ lines, target }: { lines: CommissionLine[]; target: string }) {
  return (
    <section className={CARD}>
      <div className="px-4 py-3">
        <h2 className={H2}>À venir</h2>
        {lines.length > 0 && <p className="text-[13px] text-muted-foreground">Passe dans « {target} » dès que le client a tout payé.</p>}
      </div>
      {lines.length ? <ul>{lines.map((l) => <CommissionRow key={l.trip_id} l={l} />)}</ul> : <p className="px-4 pb-4 text-sm text-muted-foreground">Aucun voyage en cours de paiement.</p>}
    </section>
  );
}

/** Each payout unfolds on the trips it paid. `action`: what can be done with it. */
export function PayoutsCard({ payouts, action }: { payouts: Payout[]; action?: (p: Payout) => React.ReactNode }) {
  return (
    <section className={CARD}>
      <h2 className={cn(H2, "px-4 py-3")}>Versements</h2>
      {payouts.length === 0 ? <p className="px-4 pb-4 text-sm text-muted-foreground">Aucun versement pour le moment.</p> : (
        <ul>
          {payouts.map((p) => (
            <li key={p.id} className="border-t border-line">
              <details className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2.5 outline-none hover:bg-sunken/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium tabular-nums">{frDay(p.paid_on)}</span>
                    <span className="block truncate text-[13px] text-muted-foreground">
                      {METHODS.find((m) => m.value === p.method)?.label} · {count(p.trips.length, "voyage")}{p.invoice_number && ` · facture ${p.invoice_number}`}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">{money(p.amount_cents)}</span>
                  <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                </summary>
                <div className="bg-sunken/60 px-4 py-3 text-sm">
                  <ul className="space-y-1.5">
                    {p.trips.map((t, i) => (
                      <li key={i} className="flex justify-between gap-4">
                        <span className="min-w-0">{t.client}{t.destination && <span className="text-muted-foreground"> · {t.destination}</span>}</span>
                        <span className={cn("shrink-0 tabular-nums", t.amount_cents < 0 && "text-destructive")}>{money(t.amount_cents)}</span>
                      </li>
                    ))}
                  </ul>
                  {action?.(p)}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
