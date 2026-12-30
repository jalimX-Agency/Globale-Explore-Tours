"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { loadLines } from "@/app/admin/(crm)/crm/rapports/actions";
import type { ReportGroup, ReportLines, ReportMoney, ReportSplit } from "@/lib/crm-types";
import { frDay } from "@/lib/quote";
import type { Period } from "@/lib/report";
import { count, money } from "@/lib/trip";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { ROW } from "../apporteur/commission-parts";
import { OwedRow } from "./report-cards";

const STATE = { won: { label: "Vendue", variant: "success" }, live: { label: "En cours", variant: "warning" }, lost: { label: "Perdue", variant: "secondary" } } as const;

/** A list to read: the title stays in view, the lines scroll. */
function ListDialog({ title, subtitle, onClose, children }: { title: string; subtitle: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={cn(phoneSheet, "flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 max-sm:pb-0 sm:max-w-lg")}>
        <div className="space-y-1.5 py-4 pr-12 pl-4">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h3 className="eyebrow border-t border-line bg-sunken px-4 py-1.5">{title}</h3><ul className="[&>li:first-child]:border-t-0">{children}</ul></section>;
}

function Line({ href, client, text, children }: { href: string; client: string; text: string; children: React.ReactNode }) {
  return (
    <li className={cn(ROW, "relative flex items-center justify-between gap-3 hover:bg-sunken/60")}>
      <span className="min-w-0">
        <Link href={href} className="font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{client}</Link>
        <span className="block text-[13px] text-pretty text-muted-foreground tabular-nums">{text}</span>
      </span>
      {children}
    </li>
  );
}

export function LinesDialog({ title, subtitle, period, by, group, onClose }: { title: string; subtitle: string; period: Period; by: ReportSplit; group: ReportGroup; onClose: () => void }) {
  const [lines, setLines] = useState<ReportLines | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { key: preset, from, to, month } = period;

  useEffect(() => {
    let here = true;
    loadLines({ key: preset, from, to, month }, by, group.key).catch(() => null).then((l) => here && setLines(l ?? "failed"));
    return () => { here = false; };
  }, [preset, from, to, month, by, group.key, attempt]);

  return (
    <ListDialog title={title} subtitle={subtitle} onClose={onClose}>
      {lines === null && <p role="status" className="border-t border-line px-4 py-9 text-center text-muted-foreground">Chargement…</p>}
      {lines === "failed" && (
        <div role="alert" className="space-y-3 border-t border-line px-4 py-9 text-center">
          <p>Le CRM ne répond pas.</p>
          <Button variant="outline" className="max-lg:h-11" onClick={() => { setLines(null); setAttempt(attempt + 1); }}>Réessayer</Button>
        </div>
      )}
      {lines !== null && lines !== "failed" && (
        <>
          {!!lines.trips?.length && (
            <Section title={`${count(lines.trips.length, "voyage vendu", "voyages vendus")}, ${money(group.cents ?? 0)}`}>
              {lines.trips.map((t) => (
                <Line key={t.id} href={`/admin/crm/dossiers/${t.id}`} client={t.client} text={`${t.destination ?? "Destination à préciser"} · vendu le ${frDay(t.date)}`}>
                  <span className="shrink-0 font-semibold tabular-nums">{money(t.total_cents)}</span>
                </Line>
              ))}
            </Section>
          )}
          {lines.requests.length > 0 && (
            <Section title={`${count(lines.requests.length, "demande")} reçue${lines.requests.length > 1 ? "s" : ""}`}>
              {lines.requests.map((r) => (
                <Line key={r.id} href={`/admin/crm/prospects/${r.contact_id}`} client={r.client} text={[r.destination ?? "Destination à préciser", `reçue le ${frDay(r.date)}`, r.reason].filter(Boolean).join(" · ")}>
                  <Badge variant={STATE[r.state].variant}>{STATE[r.state].label}</Badge>
                </Line>
              ))}
            </Section>
          )}
          {!lines.trips?.length && lines.requests.length === 0 && <p className="border-t border-line px-4 py-9 text-center text-muted-foreground">Plus rien ici : les chiffres viennent de changer.</p>}
        </>
      )}
    </ListDialog>
  );
}

export function OwedDialog({ owed, onClose }: { owed: ReportMoney["owed"]; onClose: () => void }) {
  return (
    <ListDialog title="À encaisser" subtitle={`${count(owed.lines.length, "dossier")}, ${money(owed.cents)}`} onClose={onClose}>
      <ul>{owed.lines.map((l) => <OwedRow key={l.id} l={l} />)}</ul>
    </ListDialog>
  );
}
