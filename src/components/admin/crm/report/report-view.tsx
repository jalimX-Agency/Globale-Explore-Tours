"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Report, ReportSplit } from "@/lib/crm-types";
import { PERIODS, periodLabel, SPLITS, type Period } from "@/lib/report";
import { count, money } from "@/lib/trip";
import { PageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";
import { CARD } from "../apporteur/commission-parts";
import { AskDialog } from "./ask-dialog";
import { DatesDialog } from "./dates-dialog";
import { ExportDialog } from "./export-dialog";
import { LinesDialog, OwedDialog } from "./lines-dialog";
import { MonthsChart } from "./months-chart";
import { OutcomeCard, OwedCard, Pill, SplitCard } from "./report-cards";

type Opened = "dates" | "export" | "ask" | null;

/**
 * The whole report. The period, the chosen split and the open list live in the address: going to a client and back
 * finds the page as it was left.
 */
export function ReportView({ report, period }: { report: Report; period: Period }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [opened, setOpened] = useState<Opened>(null);
  const { sold, received, owed, months } = report;
  const admin = !!sold && !!received && !!owed && !!months;

  const splits = SPLITS.filter((s) => report.groups[s.key]);
  const split = splits.find((s) => s.key === params.get("vue"))?.key ?? "destination";
  const [listBy, ...rest] = (params.get("voir") ?? "").split("~");
  const listKey = rest.join("~");
  const list = splits.find((s) => s.key === listBy)?.key;
  const group = list && report.groups[list]?.find((g) => g.key === listKey);

  /** Another period: asks the CRM again, and keeps the current figures on screen meanwhile. */
  function go(change: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    next.delete("voir");
    for (const [k, v] of Object.entries(change)) if (v === null) next.delete(k); else next.set(k, v);
    start(() => router.push(`${path}${next.size ? `?${next}` : ""}`, { scroll: false }));
  }

  /** What only this screen needs to know: no request, and no step in the history. */
  function note(key: "vue" | "voir", value: string | null) {
    const next = new URLSearchParams(window.location.search);
    if (value === null) next.delete(key); else next.set(key, value);
    window.history.replaceState(null, "", `${path}${next.size ? `?${next}` : ""}`);
  }

  const custom = !period.key || period.month;
  const lists = <SplitCard groups={report.groups[split] ?? []} split={split} splits={splits} admin={admin} sold={sold?.count ?? 0} onSplit={(s: ReportSplit) => note("vue", s === "destination" ? null : s)} onOpen={(key) => note("voir", `${split}~${key}`)} />;

  return (
    <div className="space-y-4">
      <PageHeader title="Rapports" action={<Button variant="accent" className="max-lg:h-11 max-sm:w-full" onClick={() => setOpened("export")}>Exporter</Button>} />
      <div data-tour="periode" role="group" aria-label="Période" className="flex flex-wrap gap-1.5">
        {PERIODS.map((p) => (
          <Pill key={p.key} on={period.key === p.key && !period.month} onClick={() => go({ periode: p.key === "annee" ? null : p.key, du: null, au: null, mois: null })}>{p.label}</Pill>
        ))}
        <Pill on={!!custom} aria-haspopup="dialog" onClick={() => setOpened("dates")}>{custom ? periodLabel(period) : "Autres dates"}</Pill>
      </div>
      <p role="status" className="sr-only">{pending ? "Chargement…" : `Période : ${periodLabel(period)}`}</p>

      <div aria-busy={pending} className={cn("space-y-4 transition-opacity motion-reduce:transition-none", pending && "opacity-50")}>
        {admin ? (
          <>
            <Figures items={[
              {
                label: "Vendu", value: money(sold.cents), before: sold.year_before_cents,
                text: `${count(sold.count, "voyage")}${sold.pending_count ? `, et ${sold.pending_count} en attente d'acompte (${money(sold.pending_cents)})` : ""}`,
              },
              { label: "Encaissé", value: money(received.cents), before: received.year_before_cents, text: "Paiements reçus, remboursements déduits" },
              {
                label: "Reste à encaisser aujourd'hui", value: money(owed.cents),
                text: <>{count(owed.lines.length, "dossier")}{owed.late_cents > 0 && <>, dont <span className="font-semibold text-destructive">{money(owed.late_cents)} en retard</span></>}</>,
              },
            ]} />
            <MonthsChart months={months} chosen={period.month} busy={pending} onChoose={(m) => go({ mois: m === period.month ? null : m })} />
            <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
              {lists}
              <div className="space-y-4">
                <OwedCard owed={owed} onAll={() => note("voir", "encaisser")} />
                <OutcomeCard r={report.requests} />
              </div>
            </div>
            <details className="max-w-prose text-sm text-muted-foreground">
              <summary className="cursor-pointer rounded-sm py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:py-3">Comment ces chiffres sont comptés</summary>
              <div className="space-y-2 pt-1">
                <p><b className="font-semibold text-foreground">Vendu</b> : le prix des voyages dont l&apos;acompte est reçu, à la date de création du dossier. Un voyage annulé ne compte plus.</p>
                <p><b className="font-semibold text-foreground">Encaissé</b> : les paiements notés dans les dossiers, à la date où ils ont été reçus. Un remboursement se déduit le jour où il est fait.</p>
                <p><b className="font-semibold text-foreground">Devenues ventes</b> : parmi les demandes reçues pendant la période, celles qui ont été gagnées, même plus tard et même si l&apos;acompte n&apos;est pas encore reçu. Les fiches archivées comptent aussi.</p>
                <p><b className="font-semibold text-foreground">Destination</b> : le pays reconnu dans le nom du voyage. Sans pays reconnu, le voyage est dans « Autres ».</p>
              </div>
            </details>
          </>
        ) : (
          <>
            <Figures items={[
              { label: "Vos demandes", value: report.requests.total },
              { label: "Vendues", value: report.requests.won },
              { label: "En cours", value: report.requests.live },
            ]} />
            <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
              {lists}
              <OutcomeCard r={report.requests} />
            </div>
            <p className="text-sm text-muted-foreground">
              Ce rapport ne montre pas de montants.{" "}
              <button type="button" onClick={() => setOpened("ask")} className="inline-flex cursor-pointer items-center rounded-sm font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:min-h-11">Demander un rapport avec montants</button>
            </p>
          </>
        )}
      </div>

      {opened === "dates" && <DatesDialog from={report.from} to={report.to} onClose={() => setOpened(null)} onChoose={(du, au) => { setOpened(null); go({ periode: null, mois: null, du, au }); }} />}
      {opened === "export" && <ExportDialog report={report} period={period} onClose={() => setOpened(null)} />}
      {opened === "ask" && <AskDialog onClose={() => setOpened(null)} />}
      {group && !pending && <LinesDialog key={`${list}~${group.key}~${report.from}~${report.to}`} title={group.label} subtitle={periodLabel(period)} period={period} by={list} group={group} onClose={() => note("voir", null)} />}
      {owed && listBy === "encaisser" && <OwedDialog owed={owed} onClose={() => note("voir", null)} />}
    </div>
  );
}

function Figures({ items }: { items: { label: string; value: React.ReactNode; text?: React.ReactNode; before?: number }[] }) {
  return (
    <dl data-tour="chiffres" className={cn(CARD, "grid sm:grid-cols-3")}>
      {items.map((x, i) => (
        <div key={x.label} className={cn("px-4 py-3 sm:px-5 sm:py-4", i > 0 && "border-line max-sm:border-t sm:border-l")}>
          <div className="flex items-baseline justify-between gap-3 sm:block">
            <dt className="text-[13px] text-muted-foreground">{x.label}</dt>
            <dd className="font-display text-[22px] leading-tight font-medium tabular-nums sm:mt-1 sm:text-[28px]">{x.value}</dd>
          </div>
          {x.text && <dd className="mt-0.5 text-[13px] text-pretty text-muted-foreground">{x.text}</dd>}
          {!!x.before && <dd className="text-[13px] text-muted-foreground tabular-nums">Un an avant : {money(x.before)}</dd>}
        </div>
      ))}
    </dl>
  );
}
