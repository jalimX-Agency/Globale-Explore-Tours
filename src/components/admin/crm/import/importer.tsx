"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { readSheets, UnreadableFile, type Sheet } from "@/lib/import/read";
import { dateOrder, readTable, type Answers, type Column, type Table } from "@/lib/import/columns";
import { identity, isTotal, NOBODY, payload, people, readLine, startRows, stateOf, twinKey, wasMade, type Line, type Match, type Row } from "@/lib/import/rows";
import type { PastImport, SavedImport } from "@/lib/import/types";
import { frDate } from "@/lib/crm-types";
import { count, money } from "@/lib/trip";
import { cn } from "@/lib/utils";
import { HelpButton } from "@/components/admin/help/help";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/admin/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Chip } from "@/components/admin/ds/chip";
import { CancelImport } from "./cancel-import";
import { ColumnsStep } from "./columns-step";
import { Steps } from "./parts";
import { reasonOf, RowsStep, type Seen } from "./rows-step";

const HOME = "/admin/crm/prospects";
const MAX_ROWS = 5000;

/** The CRM answered no: nothing was written. Any other failure may have come after it was. */
class Refused extends Error {}

/** Sends lines to the site, which hands them to the CRM. Throws a sentence to show. */
async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/admin/crm/importer/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("La connexion a été coupée.");
  }
  if (res.status === 413) throw new Refused("Ce fichier est trop lourd. Mettez moins de colonnes dans les notes, ou coupez-le en deux.");
  if (res.redirected) throw new Error("Votre session est terminée. Connectez-vous de nouveau dans un autre onglet, puis réessayez.");
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new (res.status < 500 ? Refused : Error)(data?.message ?? "Le CRM n'a pas répondu.");
  return data as T;
}

const said = (e: unknown) => (e instanceof Error ? e.message : "Le CRM n'a pas répondu.");

type Opened = { name: string; sheets: Sheet[]; sheet: number; table: Table; remembered: boolean };
type Sending = { body: unknown; /** Whether a trip is still to come. */ coming: boolean; titles: string[]; left: string[][]; state: "running" | "failed" | "refused"; error?: string };

export function Importer({ past }: { past: SavedImport[] }) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [problem, setProblem] = useState<UnreadableFile | null>(null);
  const [opening, setOpening] = useState(false);
  const [file, setFile] = useState<Opened | null>(null);
  const [columns, setColumns] = useState<Column[]>([]);
  const [answers, setAnswers] = useState<Answers>({});
  const [rows, setRows] = useState<Row[]>([]);
  const [rank, setRank] = useState(new Map<number, number>());
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<Sending | null>(null);
  const [done, setDone] = useState<PastImport | null>(null);
  const [cancelling, setCancelling] = useState<PastImport | null>(null);
  const [quitting, setQuitting] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);

  const order = file ? (((o) => (o.doubt ? (answers.date ?? "fr") : o.order))(dateOrder({ columns, rows: file.table.rows }))) : "fr";
  const working = step === 2 || step === 3 || sending?.state === "running" && !done;

  // Closing the tab would lose the corrections, or the answer of an import in progress.
  useEffect(() => {
    if (!working) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [working]);

  function go(n: number) {
    setStep(n);
    setError(null);
    toast.dismiss("import"); // its "Défaire" belongs to the step being left
    window.scrollTo(0, 0);
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  }

  function openSheet(name: string, sheets: Sheet[], sheet: number) {
    const { remembered, ...table } = readTable(sheets[sheet], past);
    if (!table.rows.length || !table.columns.length) throw new UnreadableFile(sheets.length > 1 ? `La feuille « ${sheets[sheet].name} » ne contient aucune ligne.` : `« ${name} » ne contient que des titres.`, "Choisissez un fichier avec un client ou un voyage par ligne.");
    if (table.rows.length > MAX_ROWS) throw new UnreadableFile(`« ${name} » contient ${table.rows.length.toLocaleString("fr-FR")} lignes.`, "Un import en prend 5 000 au plus. Coupez le fichier en deux et importez chaque partie.");
    setFile({ name, sheets, sheet, table, remembered: remembered !== null });
    setColumns(table.columns);
    setAnswers(remembered && remembered !== true ? remembered : {});
    setRows([]);
  }

  async function open(picked: File | undefined) {
    if (!picked || opening) return;
    setOpening(true);
    setProblem(null);
    try {
      const sheets = await readSheets(picked);
      // The fullest sheet is almost always the right one; the others stay one choice away.
      openSheet(picked.name, sheets, sheets.reduce((best, s, i) => (s.rows.length > sheets[best].rows.length ? i : best), 0));
      go(2);
    } catch (e) {
      if (!(e instanceof UnreadableFile)) console.error("Import", e);
      setProblem(e instanceof UnreadableFile ? e : new UnreadableFile(`« ${picked.name} » ne s'ouvre pas.`, "Vérifiez qu'il n'est pas ouvert ailleurs, puis réessayez."));
    }
    setOpening(false);
  }

  /** Reads every line and asks the CRM who these people are. Corrections already made are kept. */
  async function check() {
    if (!file) return;
    setChecking(true);
    setError(null);
    try {
      const before = new Map(rows.map((r) => [r.id, r]));
      const fresh = startRows(file.table).map((r): Row => {
        const was = before.get(r.id);
        return was ? { ...r, fixed: was.fixed, out: was.out && !was.why, same: was.same } : r;
      });
      const lines = fresh.map((r) => readLine(r, columns, order, answers));
      const { rows: matches } = await post<{ rows: Match[] }>("verifier", { rows: lines.map(identity) });
      const twins = new Set<string>();
      const next = fresh.map((r, i): Row => {
        const line = lines[i];
        const row = { ...r, match: matches[i] ?? NOBODY };
        // Seen on what the file says: correcting one of two identical lines does not make them different.
        const key = twinKey(readLine({ ...row, fixed: {} }, columns, order, answers));
        const twice = !!line.name && twins.has(key);
        twins.add(key);
        // Taken back by hand before going back to the columns: that choice stays.
        const was = before.get(r.id);
        if (was?.why && !was.out) return { ...row, why: was.why };
        if (isTotal(line)) return { ...row, out: true, why: "total" };
        // An answer already given holds as long as that person still has this name.
        const person = row.match.namesakes.find((p) => p.id === row.same);
        if (!person && row.same !== "other") row.same = undefined;
        if (row.match.contact?.already || person?.already) return { ...row, out: true, why: "already" };
        if (twice) return { ...row, out: true, why: "twice" };
        return row;
      });
      setRows(next);
      setRank(new Map(next.map((r, i) => [r.id, { bad: 0, ask: 1, ok: 2, out: 3 }[stateOf(r, lines[i])]])));
      go(3);
    } catch (e) {
      setError(said(e));
    }
    setChecking(false);
  }

  async function recheck(row: Row, line: Line): Promise<Row | null> {
    try {
      const { rows: [match] } = await post<{ rows: Match[] }>("verifier", { rows: [identity(line)] });
      return { ...row, match, same: undefined, ...(match.contact?.already ? { out: true, why: "already" } : {}) };
    } catch {
      return null;
    }
  }

  async function send(s: Sending) {
    setSending({ ...s, state: "running", error: undefined });
    try {
      const res = await post<PastImport>("envoyer", s.body);
      setDone(res);
      setSending({ ...s, state: "running" });
      router.refresh();
      requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
    } catch (e) {
      setSending({ ...s, state: e instanceof Refused ? "refused" : "failed", error: said(e) });
    }
  }

  function start() {
    if (!file) return;
    const seen: Seen[] = rows.map((row) => { const line = readLine(row, columns, order, answers); return { row, line, state: stateOf(row, line) }; });
    const ready = seen.filter((x) => x.state === "ok");
    const left = seen.filter((x) => x.state !== "ok");
    const who = people(ready);
    setDone(null);
    go(4);
    void send({
      state: "running", coming: ready.some((x) => x.line.departure && !wasMade(x.line)),
      titles: ["Pourquoi", ...file.table.columns.map((c) => c.title)],
      left: left.map((x) => [reasonOf(x), ...file.table.columns.map((c) => x.row.cells[c.at]?.text ?? "")]),
      // Kept when trying again: the CRM knows a sending it has already done.
      body: { uid: crypto.randomUUID(), file_name: file.name.slice(0, 255), left: left.length, columns: columns.map((c) => ({ title: c.title.slice(0, 255), field: c.field })), answers, rows: ready.map((x) => payload(x, who.get(x.row.id)!)) },
    });
  }

  function restart() {
    setFile(null); setRows([]); setSending(null); setDone(null); setProblem(null);
    go(1);
  }

  const finished = step === 4 && !!done;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div className="flex items-center gap-2.5">
        <h1 ref={title} tabIndex={-1} className="font-display text-[28px] leading-none font-medium outline-none">Importer un fichier</h1>
        <HelpButton />
        </div>
        {step === 1 ? <Link href={HOME} className={cn(buttonVariants({ variant: "link" }), "px-0 max-lg:h-11")}>Quitter l&apos;import</Link>
          : finished ? <Button variant="link" className="px-0 max-lg:h-11" onClick={restart}>Importer un autre fichier</Button>
          : step < 4 && <Button variant="link" className="px-0 max-lg:h-11" onClick={() => setQuitting(true)}>Quitter l&apos;import</Button>}
      </div>
      <Steps step={step} onGo={step < 4 && !checking ? go : undefined} />

      {step === 1 && <FileStep problem={problem} opening={opening} onFile={open} past={past} onCancel={setCancelling} />}
      {step === 2 && file && (
        <ColumnsStep
          fileName={file.name} sheets={file.sheets} sheet={file.sheet} table={file.table} columns={columns} onColumns={setColumns} answers={answers} onAnswers={setAnswers}
          remembered={file.remembered} busy={checking} error={error} onBack={() => go(1)} onNext={check}
          onSheet={(i) => { try { openSheet(file.name, file.sheets, i); setError(null); } catch (e) { setError(said(e)); } }}
        />
      )}
      {step === 3 && file && <RowsStep rows={rows} onRows={setRows} rank={rank} columns={columns} order={order} answers={answers} recheck={recheck} onBack={() => go(2)} onImport={start} />}
      {step === 4 && sending && (done ? <Done result={done} sending={sending} onCancel={() => setCancelling(done)} /> : <Running sending={sending} onRetry={() => void send(sending)} onBack={() => go(3)} />)}

      {cancelling && (
        <CancelImport
          item={cancelling}
          onClose={() => setCancelling(null)}
          onDone={() => { setCancelling(null); if (done) restart(); router.refresh(); requestAnimationFrame(() => title.current?.focus({ preventScroll: true })); }}
        />
      )}
      {quitting && (
        <AlertDialog open onOpenChange={setQuitting}>
          <AlertDialogContent>
            <AlertDialogTitle>Quitter l&apos;import ?</AlertDialogTitle>
            <AlertDialogDescription>Rien n&apos;a encore été ajouté au CRM. Vos corrections seront perdues.</AlertDialogDescription>
            <div className="flex flex-wrap justify-end gap-2 max-lg:[&_button]:min-h-11">
              <AlertDialogCancel size="sm">Continuer l&apos;import</AlertDialogCancel>
              <Button size="sm" variant="destructive" onClick={() => router.push(HOME)}>Quitter</Button>
            </div>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

const added = (c: PastImport["counts"]) => [c.trips > 0 && count(c.trips, "voyage"), (c.created > 0 || !c.trips) && count(c.created, "nouveau client", "nouveaux clients")].filter(Boolean).join(" et ");

function FileStep({ problem, opening, onFile, past, onCancel }: {
  problem: UnreadableFile | null; opening: boolean; onFile: (f: File | undefined) => void; past: PastImport[]; onCancel: (i: PastImport) => void;
}) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-4">
      {problem && (
        <div role="alert" className="rounded-xl bg-[var(--color-status-danger-soft)] px-4 py-3 text-[var(--color-status-danger-text)]">
          <p className="font-semibold break-words">{problem.title}</p>
          <p className="text-sm">{problem.help} Rien n&apos;a été importé.</p>
        </div>
      )}
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
        onDrop={(e) => { e.preventDefault(); setOver(false); onFile(e.dataTransfer.files[0]); }}
        className={cn("grid justify-items-center gap-3 rounded-xl border border-dashed border-line-strong px-5 py-11 text-center transition-colors", over ? "border-foreground bg-sunken" : "bg-card")}
      >
        <p className="text-lg font-semibold max-sm:hidden">Déposez votre fichier ici</p>
        <p className="max-w-[52ch] text-sm text-pretty text-muted-foreground">Excel (.xlsx) ou CSV, jusqu&apos;à 5 000 lignes. Un client ou un voyage par ligne, quels que soient les titres et leur ordre.</p>
        <input ref={input} type="file" accept=".xlsx,.xlsm,.xls,.csv,.txt,.tsv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        <Button onClick={() => input.current?.click()} disabled={opening} className="max-lg:min-h-11 max-sm:w-full">{opening ? "Lecture du fichier…" : "Choisir un fichier"}</Button>
      </div>

      {past.length > 0 && (
        <section className="@container overflow-hidden rounded-xl border border-line bg-card">
          <h2 className="px-4 py-3 font-semibold">Imports précédents</h2>
          <ul>
            {past.map((i) => (
              <li key={i.id} className="grid items-center gap-x-4 gap-y-2 border-t border-line px-4 py-3 @2xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_10rem]">
                <span className="min-w-0">
                  <span className="block font-medium break-words">{i.file_name}</span>
                  <span className="text-sm text-muted-foreground">{frDate(i.at)}{i.by ? `, par ${i.by}` : ""}</span>
                </span>
                <span className="text-sm">{added(i.counts)}</span>
                <span className="@2xl:justify-self-end">
                  {i.cancelled ? <Chip>Annulé</Chip> : <Button size="sm" variant="destructive" className="max-lg:min-h-11" onClick={() => onCancel(i)} aria-label={`Annuler l'import de ${i.file_name}`}>Annuler l&apos;import</Button>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Running({ sending, onRetry, onBack }: { sending: Sending; onRetry: () => void; onBack: () => void }) {
  if (sending.state !== "running") {
    const refused = sending.state === "refused";
    return (
      <section role="alert" className="space-y-4 rounded-xl border border-line bg-card p-5">
        <h2 className="text-lg font-semibold">L&apos;import n&apos;a pas pu se terminer</h2>
        {/* The same sending is never added twice: trying again is always safe. */}
        <p className="text-sm">{sending.error}{!refused && " Vous pouvez réessayer sans risque : rien ne sera ajouté deux fois."}</p>
        <div className="flex flex-wrap gap-2 max-lg:[&_button]:min-h-11">
          {refused ? <Button onClick={onBack}>Revenir aux lignes</Button> : <Button onClick={onRetry}>Réessayer</Button>}
        </div>
      </section>
    );
  }
  return (
    <section role="status" className="rounded-xl border border-line bg-card p-5">
      <h2 className="text-lg font-semibold">Import en cours…</h2>
      <div className="my-4 h-2 overflow-hidden rounded-full bg-sunken"><div className="h-full w-1/3 animate-pulse rounded-full bg-foreground motion-reduce:animate-none" /></div>
      <p className="text-sm text-muted-foreground">Vous pouvez quitter cette page : l&apos;import continue. Le résultat sera dans les imports précédents.</p>
    </section>
  );
}

function Done({ result, sending, onCancel }: { result: PastImport; sending: Sending; onCancel: () => void }) {
  const [saving, setSaving] = useState(false);
  const c = result.counts;
  const left = sending.left.length;
  const lines = [
    c.trips > 0 && `${count(c.trips, "voyage ajouté", "voyages ajoutés")}, ${money(c.total_cents)}`,
    c.created > 0 && count(c.created, "nouveau client", "nouveaux clients"),
    c.known > 0 && (c.trips ? count(c.known, "client déjà connu a reçu son voyage", "clients déjà connus ont reçu leurs voyages") : count(c.known, "client déjà connu, inchangé", "clients déjà connus, inchangés")),
    c.already > 0 && count(c.already, "voyage ajouté entre-temps par l'équipe, non repris", "voyages ajoutés entre-temps par l'équipe, non repris"),
    left > 0 && `${count(left, "ligne laissée", "lignes laissées")} de côté`,
  ].filter(Boolean) as string[];

  async function download() {
    setSaving(true);
    try {
      const res = await fetch("/admin/crm/importer/lignes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ titles: sending.titles, rows: sending.left }) });
      if (!res.ok || res.redirected) throw new Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = `${result.file_name.replace(/\.[^.]+$/, "")} - lignes laissées.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch {
      toast.error("Le fichier n'a pas pu être préparé. Réessayez.", { id: "import" });
    }
    setSaving(false);
  }

  return (
    <section role="status" className="space-y-4 rounded-xl border border-line bg-card p-5">
      <h2 className="text-lg font-semibold">Import terminé</h2>
      <ul className="space-y-1">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
      <div className="flex flex-wrap gap-2 max-lg:[&>*]:min-h-11 max-sm:[&>*]:w-full">
        <Link href={c.trips ? `/admin/crm/dossiers?filter=${sending.coming ? "tous" : "termine"}` : `${HOME}?filter=tous`} className={buttonVariants()}>{c.trips ? "Voir les dossiers" : "Voir les clients"}</Link>
        {left > 0 && <Button variant="outline" onClick={download} disabled={saving}>{saving ? "Préparation…" : left > 1 ? `Télécharger les ${left} lignes laissées` : "Télécharger la ligne laissée"}</Button>}
        <Button variant="destructive" onClick={onCancel}>Annuler l&apos;import</Button>
      </div>
      {left > 0 && <p className="text-sm text-muted-foreground">Corrigez ces lignes dans le fichier téléchargé, puis importez-le : les colonnes seront déjà reconnues.</p>}
    </section>
  );
}
