"use client";

import { useRef, useState } from "react";
import type { Sheet } from "@/lib/import/read";
import { blocking, dateOrder, FIELDS, has, isTwice, LABEL, withTrips, type Answers, type Column, type Field, type Table } from "@/lib/import/columns";
import { readDay } from "@/lib/import/rows";
import { count } from "@/lib/trip";
import { cn } from "@/lib/utils";
import { Button } from "@/components/admin/ui/button";
import { fieldBase } from "@/components/admin/ui/field";
import { Chip } from "@/components/admin/ds/chip";
import { Choice, Footer } from "./parts";

const GRID = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 @3xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.5fr)_15rem_7.5rem]";

const longDay = (day: string | null) => (day ? new Date(`${day}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }) : "");

function Status({ column }: { column: Column }) {
  if (!column.field) return <span className="text-[13px] text-muted-foreground">Ignorée</span>;
  if (column.how === "guess") return <Chip tone="warn">À confirmer</Chip>;
  return <span className="text-[13px] text-muted-foreground">{column.how === "unknown" ? "Non reconnue" : "Reconnue"}</span>;
}

/** What each column becomes, and the few things the file does not say. */
export function ColumnsStep({ fileName, sheets, sheet, onSheet, table, columns, onColumns, answers, onAnswers, remembered, busy, error, onBack, onNext }: {
  fileName: string; sheets: Sheet[]; sheet: number; onSheet: (i: number) => void;
  table: Table; columns: Column[]; onColumns: (c: Column[]) => void; answers: Answers; onAnswers: (a: Answers) => void;
  remembered: boolean; busy: boolean; error: string | null; onBack: () => void; onNext: () => void;
}) {
  const [tried, setTried] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const block = blocking(columns);
  const trips = withTrips(columns);
  const { doubt } = dateOrder({ columns, rows: table.rows });
  const askPaid = trips && has(columns, "total") && !has(columns, "paid");

  // Choosing a meaning, even the one proposed, is agreeing to it.
  const choose = (at: number, field: Field) => onColumns(columns.map((c) => (c.at === at ? { ...c, field, how: "sure" } : c)));

  function next() {
    if (!block) return onNext();
    setTried(true);
    const at = block.at ?? columns[0]?.at;
    list.current?.querySelector<HTMLSelectElement>(`[data-column="${at}"]`)?.focus();
  }

  return (
    <div className="space-y-4">
      <section className="@container overflow-hidden rounded-xl border border-line bg-card">
        <header className="flex flex-wrap items-end justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <h2 className="font-semibold break-words">{fileName}</h2>
            <p className="text-sm text-muted-foreground">
              {count(table.rows.length, "ligne")}, {table.headerLine ? `titres trouvés à la ligne ${table.headerLine}` : "aucun titre de colonne trouvé"}
            </p>
          </div>
          {sheets.length > 1 && (
            <label className="grid gap-1 text-[13px] text-muted-foreground max-sm:w-full">
              Feuille
              <select value={sheet} onChange={(e) => onSheet(Number(e.target.value))} className={cn(fieldBase, "h-9 sm:w-56 max-lg:h-11 max-lg:text-base")}>
                {sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
              </select>
            </label>
          )}
        </header>
        {remembered && <p className="mx-4 mb-3 rounded-lg bg-[var(--color-status-success-soft)] px-3 py-2 text-sm">Mêmes colonnes qu&apos;un import précédent : vos choix sont repris.</p>}
        <div className={cn(GRID, "hidden bg-sunken py-2 @3xl:grid")} aria-hidden>
          <span className="eyebrow">Colonne du fichier</span><span className="eyebrow">Exemples</span><span className="eyebrow">Devient</span>
        </div>
        <ul ref={list}>
          {columns.map((c) => {
            const twice = isTwice(columns, c);
            return (
              <li key={c.at} className={cn(GRID, "border-t border-line", !c.field && "text-muted-foreground")}>
                <span className={cn("min-w-0 break-words", c.field && "font-medium")}>{c.title}</span>
                <span className="truncate text-sm text-muted-foreground @max-3xl:col-span-2 @max-3xl:row-start-2">{c.samples.slice(0, 3).join(" · ") || "Vide"}</span>
                <select
                  value={c.field}
                  data-column={c.at}
                  onChange={(e) => choose(c.at, e.target.value as Field)}
                  aria-label={`Sens de la colonne ${c.title}`}
                  aria-invalid={twice || (tried && block?.at === c.at) || undefined}
                  aria-describedby={twice ? `twice-${c.at}` : undefined}
                  className={cn(fieldBase, "h-9 @max-3xl:col-span-2 max-lg:h-11 max-lg:text-base", !c.field && "text-muted-foreground")}
                >
                  {FIELDS.map((g) => (
                    <optgroup key={g.group} label={g.group}>
                      {g.items.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                    </optgroup>
                  ))}
                </select>
                <span className="@max-3xl:col-start-2 @max-3xl:row-start-1"><Status column={c} /></span>
                {twice && <p id={`twice-${c.at}`} className="col-span-2 text-[13px] text-destructive @3xl:col-start-3">« {LABEL[c.field]} » est déjà choisi pour une autre colonne.</p>}
              </li>
            );
          })}
        </ul>
      </section>

      {(doubt || askPaid) && (
        <section className="space-y-5 rounded-xl border border-line bg-card p-4">
          <h2 className="font-semibold">À préciser</h2>
          {doubt && (
            <Choice
              name="date" legend={`« ${doubt} », c'est quel jour ?`} hint="Rien dans le fichier ne permet de le savoir."
              value={answers.date ?? "fr"} onChange={(date) => onAnswers({ ...answers, date })}
              options={[["fr", longDay(readDay({ text: doubt }, "fr"))], ["us", longDay(readDay({ text: doubt }, "us"))]]}
            />
          )}
          {askPaid && (
            <Choice
              name="paid" legend="Ces voyages ont-ils été payés ?" hint="Le fichier n'a pas de colonne pour les paiements."
              value={answers.paid ?? "yes"} onChange={(paid) => onAnswers({ ...answers, paid })}
              options={[["yes", "Oui, en entier"], ["unknown", "Je ne sais pas"]]}
            />
          )}
        </section>
      )}

      <Footer
        status={error ?? block?.text ?? (trips ? "" : "Aucune colonne de voyage : seuls des clients seront ajoutés.")}
        wrong={!!(error ?? block)}
      >
        <Button variant="outline" onClick={onBack} disabled={busy}>Changer de fichier</Button>
        <Button onClick={next} disabled={busy} aria-disabled={!!block || undefined} className="aria-disabled:bg-sunken aria-disabled:text-muted-foreground">{busy ? "Vérification…" : "Vérifier les lignes"}</Button>
      </Footer>
    </div>
  );
}
