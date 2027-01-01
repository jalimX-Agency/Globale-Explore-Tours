"use client";

import { Fragment, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { has, withTrips, type Answers, type Column, type Field } from "@/lib/import/columns";
import { people, readLine, stateOf, wasMade, type Line, type Row, type State } from "@/lib/import/rows";
import { frDay } from "@/lib/quote";
import { count, money } from "@/lib/trip";
import { cn } from "@/lib/utils";
import { Button } from "@/components/admin/ui/button";
import { Chip } from "@/components/admin/ds/chip";
import { fieldBase } from "@/components/admin/ui/field";
import { SelectAll, SelectionBar, SelectRow, useSelection } from "../selection";
import { Choice, Footer } from "./parts";

const GRID = "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2.5 @3xl:grid-cols-[auto_3rem_minmax(0,1.3fr)_minmax(0,1.5fr)_7.5rem_10.5rem]";
const PAGE = 100;
const WHY = { already: "Déjà dans le CRM", twice: "Écrite deux fois", total: "Ligne de total" };
const PLACEHOLDER: Partial<Record<Field, string>> = { departure: "JJ/MM/AAAA", return: "JJ/MM/AAAA", sold: "JJ/MM/AAAA" };
/** A value that cannot be read helps to find the line, not to write the right one. */
const KEEP: Field[] = ["name", "email", "phone"];

export type Seen = { row: Row; line: Line; state: State };

type Tab = "all" | "fix" | "out";

export function RowsStep({ rows, onRows, rank, columns, order, answers, recheck, onBack, onImport }: {
  rows: Row[]; onRows: (change: (rows: Row[]) => Row[]) => void;
  /** The order of the list, decided when it opened: a corrected line stays where it is. */
  rank: Map<number, number>;
  columns: Column[]; order: "fr" | "us"; answers: Answers;
  /** Asks the CRM again about one line whose client or date changed. Null: no answer. */
  recheck: (row: Row, line: Line) => Promise<Row | null>;
  onBack: () => void; onImport: () => void;
}) {
  const [tab, setTab] = useState<Tab>("all");
  const [shown, setShown] = useState(PAGE);
  // The line just settled stays in "À régler" until another one is touched.
  const [held, setHeld] = useState<number | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const trips = withTrips(columns);

  const all: Seen[] = useMemo(() => rows.map((row) => {
    const line = readLine(row, columns, order, answers);
    return { row, line, state: stateOf(row, line) };
  }), [rows, columns, order, answers]);
  const figures = useMemo(() => {
    const ready = all.filter((x) => x.state === "ok");
    const who = new Set<string>();
    const known = new Set<string>();
    for (const p of people(ready).values()) (p.contact ? known : who).add(p.key);
    return {
      ready: ready.length, created: who.size, known: known.size,
      cents: ready.reduce((s, x) => s + (x.line.total ?? 0), 0),
      coming: trips ? ready.filter((x) => !wasMade(x.line)).length : 0,
      owed: ready.filter((x) => wasMade(x.line) && x.line.paid !== null && x.line.total !== null && x.line.paid < x.line.total),
      toFix: all.filter((x) => x.state === "bad" || x.state === "ask").length,
      out: all.filter((x) => x.state === "out").length,
      already: all.filter((x) => x.state === "out" && x.row.why === "already").length,
    };
  }, [all, trips]);

  const list = all
    .filter((x) => (tab === "all" ? true : tab === "out" ? x.state === "out" : x.state === "bad" || x.state === "ask" || x.row.id === held))
    .map((x) => ({ ...x, id: x.row.id }))
    .sort((a, b) => (rank.get(a.id) ?? 9) - (rank.get(b.id) ?? 9) || a.id - b.id);
  const selection = useSelection(list);
  const allOut = selection.chosen.every((x) => x.state === "out");
  const asked = selection.chosen.filter((x) => x.state === "ask");
  const n = trips ? figures.ready : figures.created;

  const patch = (ids: number[], change: (r: Row) => Row) => onRows((rs) => rs.map((r) => (ids.includes(r.id) ? change(r) : r)));
  const focusRow = (id: number) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-line="${id}"] [role=checkbox]`)?.focus({ preventScroll: true }));

  function leave() {
    const ids = selection.chosen.filter((x) => x.state !== "out").map((x) => x.id);
    patch(ids, (r) => ({ ...r, out: true }));
    selection.clear();
    toast.success(`${count(ids.length, "ligne laissée", "lignes laissées")} de côté.`, { id: "import", action: { label: "Défaire", onClick: () => patch(ids, (r) => ({ ...r, out: false })) } });
  }
  function take() {
    const ids = selection.ids;
    patch(ids, (r) => ({ ...r, out: false }));
    selection.clear();
    toast.success(`${count(ids.length, "ligne reprise", "lignes reprises")}.`, { id: "import", action: { label: "Défaire", onClick: () => patch(ids, (r) => ({ ...r, out: true })) } });
  }

  /** The same answer goes to every line of the file that asks about the same name. */
  function same(ids: number[], answer: "same" | "other") {
    const names = new Set(all.filter((x) => ids.includes(x.row.id)).map((x) => x.row.match.namesakes.map((p) => p.id).join()));
    setHeld(ids[0]);
    onRows((rs) => rs.map((r) => {
      if (r.match.contact || !r.match.namesakes.length || !names.has(r.match.namesakes.map((p) => p.id).join())) return r;
      const person = answer === "same" ? r.match.namesakes[0] : null;
      // Chosen by hand from several of that name: kept as it is.
      const keep = person && typeof r.same === "number" && r.match.namesakes.some((p) => p.id === r.same) ? r.same : person?.id;
      const already = r.match.namesakes.find((p) => p.id === keep)?.already;
      return { ...r, same: keep ?? "other", ...(already ? { out: true, why: "already" as const } : r.why === "already" && !person ? { out: false, why: undefined } : {}) };
    }));
  }
  const pick = (id: number, person: number) => patch([id], (r) => {
    const already = r.match.namesakes.find((p) => p.id === person)?.already;
    return { ...r, same: person, ...(already ? { out: true, why: "already" } : {}) };
  });

  async function fix(x: Seen, field: Field, value: string) {
    let row: Row = { ...x.row, fixed: { ...x.row.fixed, [field]: value } };
    const line = readLine(row, columns, order, answers);
    const id = row.id;
    const wrong = line.issue;
    if (["name", "email", "phone", "departure"].includes(field) && wrong?.field !== field) {
      const answer = await recheck(row, line);
      if (!answer) return void toast.error("Le CRM n'a pas répondu. Réessayez.", { id: "import" });
      row = answer;
    }
    setHeld(id);
    onRows((rs) => rs.map((r) => (r.id === id ? row : r)));
    if (wrong) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-line="${id}"] [data-fix]`)?.focus({ preventScroll: true }));
    else {
      if (!document.activeElement || document.activeElement === document.body || document.activeElement.closest(`[data-line="${id}"]`)) focusRow(id);
      toast.success(row.out ? "Ce voyage est déjà dans le CRM : la ligne est laissée de côté." : "Ligne corrigée.", { id: "import" });
    }
  }

  const go = (t: Tab) => { setTab(t); setHeld(null); setShown(PAGE); selection.clear(); };
  const late = figures.owed.reduce((s, x) => s + x.line.total! - x.line.paid!, 0);

  return (
    <div className="space-y-4">
      <dl className="grid overflow-hidden rounded-xl border border-line bg-card max-sm:divide-y max-sm:divide-line sm:grid-cols-3 sm:divide-x sm:divide-line [&>div]:px-4 [&>div]:py-3">
        <Figure label={trips ? "Voyages à ajouter" : "Clients à ajouter"} value={trips ? figures.ready : figures.created} note={trips ? money(figures.cents) : undefined} />
        <Figure label={trips ? "Nouveaux clients" : "Déjà dans le CRM"} value={trips ? figures.created : figures.known} note={trips ? figures.known ? `et ${count(figures.known, "déjà connu", "déjà connus")}` : "aucun n'est déjà connu" : "leur fiche ne change pas"} />
        <Figure label="À régler" value={figures.toFix} note={figures.toFix ? "sinon laissées de côté" : "tout est prêt"} alert={figures.toFix > 0} />
      </dl>

      <section ref={top} aria-label="Lignes du fichier" className="@container overflow-hidden rounded-xl border border-line bg-card">
        <div className="flex flex-wrap items-center gap-1.5 px-3 py-3">
          {([["all", "Toutes", all.length], ["fix", "À régler", figures.toFix], ["out", "Laissées de côté", figures.out]] as const).map(([key, label, size]) => (
            <button
              key={key} type="button" aria-pressed={tab === key} onClick={() => go(key)}
              className={cn(
                "inline-flex h-8 items-center gap-2 rounded-full border border-line px-3 text-[13px] whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:outline-none max-lg:h-11",
                tab === key ? "border-foreground bg-foreground font-medium text-background" : "bg-card text-muted-foreground hover:bg-sunken hover:text-foreground",
              )}
            >
              {label}<span className={cn("text-xs tabular-nums", key === "fix" && size > 0 && tab !== key && "font-semibold text-destructive")}>{size}</span>
            </button>
          ))}
        </div>
        {list.length === 0 ? (
          <p className="border-t border-line px-4 py-10 text-center text-muted-foreground">{tab === "fix" ? "Tout est réglé." : "Aucune ligne laissée de côté."}</p>
        ) : (
          <>
            <div className={cn(GRID, "bg-sunken py-2")}>
              <SelectAll selection={selection} />
              <span className="eyebrow hidden @3xl:block">Ligne</span>
              <span className="eyebrow">Client</span>
              <span className="eyebrow hidden @3xl:block">{trips ? "Voyage" : ""}</span>
              <span className="eyebrow hidden text-right @3xl:block">{trips ? "Prix" : ""}</span>
            </div>
            <ul>
              {list.slice(0, shown).map((x) => (
                <li key={x.id} data-line={x.id} className={cn(GRID, "border-t border-line", selection.has(x.id) && "bg-sunken")}>
                  <SelectRow selection={selection} id={x.id} name={`la ligne ${x.row.line}`} />
                  <RowCells x={x} trips={trips} />
                  {x.state !== "out" && <Settle key={`${x.line.issue?.field}|${x.row.match.contact?.id}`} x={x} onFix={fix} onSame={(a) => same([x.id], a)} onPick={(p) => pick(x.id, p)} />}
                </li>
              ))}
            </ul>
            {list.length > shown && (
              <div className="border-t border-line p-3 text-center">
                <Button variant="outline" size="sm" className="max-lg:min-h-11" onClick={() => setShown(shown + PAGE)}>Afficher {Math.min(PAGE, list.length - shown)} lignes de plus</Button>
                <p className="mt-1.5 text-[13px] text-muted-foreground tabular-nums">{shown} affichées sur {list.length}</p>
              </div>
            )}
          </>
        )}
      </section>

      {figures.already > 0 && (
        <p className="rounded-lg bg-[var(--color-status-success-soft)] px-3 py-2 text-sm">
          {count(figures.already, "voyage est déjà dans le CRM et ne sera pas ajouté", "voyages sont déjà dans le CRM et ne seront pas ajoutés")} une deuxième fois.
        </p>
      )}
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Aucun email ne part vers ces clients, et ils ne sont pas inscrits à la newsletter.</li>
        {trips && <li>Aucune commission n&apos;est calculée sur ces ventes.</li>}
        {trips && !has(columns, "sold") && <li>Le fichier n&apos;a pas de date de vente : les rapports comptent chaque vente à la date de départ{figures.coming ? ", ou aujourd'hui pour un voyage à venir" : ""}.</li>}
        {trips && <li>{figures.coming ? `${count(figures.coming, "voyage à venir apparaîtra", "voyages à venir apparaîtront")} dans les départs. Les autres seront terminés.` : "Ces voyages seront terminés : rien ne sera demandé à leur sujet."}</li>}
        {figures.owed.length > 0 && <li>{count(figures.owed.length, "voyage terminé n'est pas entièrement payé", "voyages terminés ne sont pas entièrement payés")} dans le fichier : {money(late)} compteront comme impayés.</li>}
      </ul>

      <Footer
        status={figures.toFix ? `${count(figures.toFix, "ligne non réglée restera", "lignes non réglées resteront")} de côté.` : ""}
        above={
          <SelectionBar selection={selection} feminine>
            {asked.length > 0 && <Button size="sm" variant="outline" onClick={() => { same(asked.map((x) => x.id), "same"); selection.clear(); }}>Déjà clients</Button>}
            {allOut ? <Button size="sm" variant="outline" onClick={take}>Reprendre</Button> : <Button size="sm" variant="outline" onClick={leave}>Laisser de côté</Button>}
          </SelectionBar>
        }
      >
        <Button variant="outline" onClick={onBack}>Revoir les colonnes</Button>
        <Button onClick={() => n && onImport()} aria-disabled={!n || undefined} className="aria-disabled:bg-sunken aria-disabled:text-muted-foreground">{n ? `Importer ${count(n, trips ? "voyage" : "client")}` : "Rien à importer"}</Button>
      </Footer>
    </div>
  );
}

function Figure({ label, value, note, alert }: { label: string; value: number; note?: string; alert?: boolean }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn("font-display text-2xl leading-tight font-medium tabular-nums", alert && "text-destructive")}>{value.toLocaleString("fr-FR")}</dd>
      {note && <dd className="text-sm text-muted-foreground">{note}</dd>}
    </div>
  );
}

function RowCells({ x: { row, line, state }, trips }: { x: Seen; trips: boolean }) {
  const faded = state === "out" && "opacity-60";
  // A value that cannot be read still shows as it was written: the sentence under the line names it.
  const when = [line.departure ? frDay(line.departure) : null, line.travelers ? count(line.travelers, "voyageur") : null].filter(Boolean).join(", ");
  return (
    <Fragment>
      <span className={cn("hidden text-[13px] text-muted-foreground tabular-nums @3xl:block", faded)}>l. {row.line}</span>
      <span className={cn("min-w-0", faded)}>
        <span className="block truncate font-medium">{line.name || "Sans nom"}</span>
        <span className="block truncate text-[13px] text-muted-foreground"><span className="@3xl:hidden">l. {row.line} · </span>{line.email ?? line.phone ?? "Ni email ni téléphone"}</span>
      </span>
      <span className={cn("min-w-0 @max-3xl:col-span-2 @max-3xl:col-start-2 @max-3xl:row-start-2", faded, !trips && "hidden @3xl:block")}>
        {trips && (
          <>
            <span className="block truncate text-sm">{line.trip ?? "Voyage sans nom"}</span>
            {when && <span className="block text-[13px] text-muted-foreground tabular-nums">{when}</span>}
          </>
        )}
      </span>
      <span className={cn("text-right text-sm tabular-nums", faded)}>
        {trips && (line.total === null ? <span className="text-[13px] text-muted-foreground">Prix inconnu</span> : (
          <>
            {money(line.total)}
            {(line.paid === null || line.paid < line.total) && <span className="block text-[13px] text-muted-foreground">{line.paid === null ? "paiement inconnu" : line.paid === 0 ? "rien de payé" : `${money(line.paid)} payés`}</span>}
          </>
        ))}
      </span>
      <span className="@max-3xl:col-span-2 @max-3xl:col-start-2 @3xl:justify-self-end">
        {state === "out" ? <Chip>{row.why ? WHY[row.why] : "Laissée de côté"}</Chip>
          : state === "bad" ? <Chip tone="problem">À corriger</Chip>
          : state === "ask" ? <Chip tone="warn">À vérifier</Chip>
          : row.match.contact || typeof row.same === "number" ? <Chip>Client déjà connu</Chip>
          : <Chip tone="money">Nouveau client</Chip>}
      </span>
    </Fragment>
  );
}

/** Under the line, what stops it and the field that settles it. */
function Settle({ x, onFix, onSame, onPick }: { x: Seen; onFix: (x: Seen, field: Field, value: string) => Promise<void>; onSame: (a: "same" | "other") => void; onPick: (person: number) => void }) {
  const { row, line } = x;
  const [busy, setBusy] = useState(false);
  const issue = line.issue;
  const spot = "col-span-2 col-start-2 @3xl:col-span-4 @3xl:col-start-3";

  if (issue) {
    const original = row.fixed[issue.field] ?? "";
    const save = async (value: string) => { setBusy(true); await onFix(x, issue.field, value); setBusy(false); };
    return (
      <form
        className={cn(spot, "flex flex-wrap items-end gap-x-3 gap-y-2 pt-1 pb-1.5")}
        onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get("v")).trim(); if (v) void save(v); }}
      >
        <p id={`why-${row.id}`} className="basis-full text-sm text-destructive">{issue.text}</p>
        <label className="grid gap-1 text-[13px] font-medium max-sm:w-full">
          {issue.label}
          <input
            name="v" data-fix defaultValue={KEEP.includes(issue.field) ? start(x, issue.field) : original} placeholder={PLACEHOLDER[issue.field]} readOnly={busy} aria-describedby={`why-${row.id}`}
            inputMode={["total", "paid"].includes(issue.field) ? "decimal" : ["travelers", "departure", "return", "sold"].includes(issue.field) ? "text" : undefined}
            onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== e.target.defaultValue && !busy) void save(v); }}
            className={cn(fieldBase, "h-9 font-normal sm:w-56 max-lg:h-11 max-lg:text-base")}
          />
        </label>
        {issue.without && <Button type="button" variant="ghost" size="sm" className="h-9 max-lg:h-11 max-sm:w-full" disabled={busy} onClick={() => void save("")}>{issue.without}</Button>}
      </form>
    );
  }
  // Answered, the question stays: an answer can be changed.
  if (!row.match.contact && row.match.namesakes.length) {
    const several = row.match.namesakes.length > 1;
    const value = row.same === undefined ? null : String(row.same);
    return (
      <div className={cn(spot, "pt-1 pb-1.5")}>
        <Choice
          name={`same-${row.id}`}
          legend={several ? "Plusieurs clients portent déjà ce nom." : "Un client porte déjà ce nom."}
          hint="Le fichier ne donne ni son email ni son téléphone."
          value={value}
          onChange={(v) => (v === "other" ? onSame("other") : several ? onPick(Number(v)) : onSame("same"))}
          options={[...row.match.namesakes.map((p): [string, string] => [String(p.id), several ? `${p.name}${p.hint ? `, ${p.hint}` : ""}` : `C'est la même personne${p.hint ? ` (${p.hint})` : ""}`]), ["other", "Une autre personne"]]}
        />
      </div>
    );
  }
  return null;
}

const start = (x: Seen, field: Field) => x.row.fixed[field] ?? (field === "name" ? x.line.name : (/^« (.*) »/.exec(x.line.issue?.text ?? "")?.[1] ?? ""));

export const reasonOf = ({ row, line, state }: Seen) =>
  state === "bad" ? line.issue!.text : state === "ask" ? "Un client porte déjà ce nom : même personne ou non ?" : row.why ? WHY[row.why] : "Laissée de côté";
