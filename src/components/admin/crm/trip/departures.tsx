"use client";

import type { Departure, Person } from "@/lib/crm-types";
import { count } from "@/lib/trip";
import { useListParams } from "@/components/admin/list-params";
import { cn } from "@/lib/utils";
import { SelectAll, SelectionBar, SelectRow, useSelection } from "../selection";
import { DepartureRow } from "./departure-row";
import { AssignMenu } from "./trip-list";
import { useTripBulk } from "./use-assign";

const GROUPS: [Departure["group"], string][] = [["away", "En voyage"], ["week", "Cette semaine"], ["month", "Dans les 30 jours"], ["later", "Plus tard"], ["undated", "Sans date"]];
const incomplete = (d: Departure) => d.missing.some((m) => m.tone !== "quiet");

/** Who leaves next and what is still missing. Worked out from the trip files: nothing is typed here. */
export function Departures({ rows, people, switcher }: { rows: Departure[]; people: Person[]; switcher: React.ReactNode }) {
  const { params, set } = useListParams();
  const only = params.get("a") === "completer";
  const shown = only ? rows.filter(incomplete) : rows;
  const selection = useSelection(shown);
  const { pending, assign } = useTripBulk(selection);
  const admin = people.length > 0;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {switcher}
        <div role="group" aria-label="Filtrer les départs" className="flex flex-wrap gap-1.5">
          {([[false, "Tous", rows.length], [true, "À compléter", rows.filter(incomplete).length]] as const).map(([on, label, n]) => (
            <button key={label} type="button" aria-pressed={only === on} onClick={() => set({ a: on ? "completer" : null })}
              className={cn("inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border px-3 text-[13px] whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2 focus-visible:outline-none max-lg:h-11",
                only === on ? "border-foreground bg-foreground font-medium text-background" : "border-line bg-card text-muted-foreground hover:bg-sunken hover:text-foreground")}>
              {label}<span className="text-xs tabular-nums">{n}</span>
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center">
          <p className="font-medium">{only && rows.length ? "Tous les départs sont prêts." : "Aucun départ prévu."}</p>
          {!rows.length && <p className="mt-1 text-sm text-muted-foreground">Un voyage apparaît ici dès que son dossier existe.</p>}
        </div>
      ) : (
        <div data-tour="liste" className="@container overflow-hidden rounded-xl border border-line bg-card">
          {admin && (
            <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 px-3 text-[13px] text-muted-foreground">
              <SelectAll selection={selection} /><span aria-hidden>Tout sélectionner</span>
            </label>
          )}
          {GROUPS.map(([key, title]) => {
            const list = shown.filter((d) => d.group === key);
            return list.length > 0 && (
              <section key={key} aria-labelledby={`g-${key}`} className="border-t border-line first:border-t-0">
                <header className="flex items-baseline justify-between gap-3 bg-sunken px-3 py-2.5">
                  <h2 id={`g-${key}`} className="eyebrow !text-foreground">{title}</h2>
                  <p className="text-[13px] text-muted-foreground tabular-nums">{count(list.length, "dossier")}, {count(list.reduce((n, d) => n + d.travelers, 0), "voyageur")}</p>
                </header>
                <ul className="divide-y divide-line">
                  {list.map((d) => <DepartureRow key={d.id} d={d} selected={selection.has(d.id)} tick={admin && <SelectRow selection={selection} id={d.id} name={`${d.client}, ${d.reference}`} />} />)}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <SelectionBar selection={selection}><AssignMenu people={people} disabled={pending} onPick={assign} /></SelectionBar>
    </>
  );
}
