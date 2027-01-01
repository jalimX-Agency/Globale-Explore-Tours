"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { fullDay, RETENTION, type DueRow, type Durations, type HandledRow, type RetentionPage } from "@/lib/personal-data";
import { count } from "@/lib/trip";
import { anonymizeRecords, keepRecords, saveDurations } from "@/app/admin/(crm)/crm/personal-data-actions";
import { FormDialog } from "@/components/admin/crm/record/form-dialog";
import { ConfirmDelete, listNames, SelectAll, SelectionBar, SelectRow, useSelection } from "@/components/admin/crm/selection";
import { Chip } from "@/components/admin/ds/chip";
import { Segmented } from "@/components/admin/editor/list";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { fieldBase } from "@/components/admin/ui/field";
import { cn } from "@/lib/utils";

const CARD = "overflow-clip rounded-xl border border-line bg-card";
const TITLE = "font-display text-[17px] leading-tight font-medium outline-none";
const FAILED = "Le CRM n'a pas répondu. Réessayez.";
const LINK = "font-semibold outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-brand-accent focus-visible:after:ring-inset";
const COLUMNS = "@max-3xl:grid-cols-[auto_minmax(0,1fr)] @3xl:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1.2fr)_12rem]";

const done = (h: HandledRow) => ({
  exported: "Copie des données préparée",
  offers_refused: "Plus d'offres",
  erased: h.why === "delai" ? "Données effacées, délai passé" : "Données effacées à sa demande",
  anonymized: h.why === "delai" ? "Données effacées, délai passé" : "Données effacées à sa demande",
  kept: `Gardée un an de plus : ${h.why?.toLowerCase() ?? ""}`,
})[h.what];

/** Why these records, and not others, wait for a decision; nothing goes without one. */
export function Retention({ page }: { page: RetentionPage }) {
  const [tab, setTab] = useState<"due" | "done">("due");
  const selection = useSelection(page.data);
  const [asking, setAsking] = useState<"keep" | "anonymize" | null>(null);
  const [pending, run] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);
  const { meta, handled } = page;

  const anonymize = () => {
    const ids = selection.ids;
    setAsking(null);
    title.current?.focus();
    run(async () => {
      try {
        const res = await anonymizeRecords(ids);
        if (!res.data) return void toast.error(res.error);
        selection.clear();
        if (res.data.done > 0) toast.success(`${count(res.data.done, "fiche anonymisée", "fiches anonymisées")}.`);
        if (res.data.left > 0) toast.warning(`${count(res.data.left, "fiche gardée", "fiches gardées")} : quelque chose a changé depuis l'ouverture de cette page.`);
      } catch (e) {
        unstable_rethrow(e);
        toast.error(FAILED);
      }
    });
  };

  return (
    <>
      <section aria-labelledby="fiches" className={cn(CARD, "@container")}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5 max-lg:[&_button]:min-h-11">
          <h2 id="fiches" ref={title} tabIndex={-1} className={TITLE}>Fiches gardées assez longtemps</h2>
          <Segmented label="Fiches" value={tab} onChange={(t) => { selection.clear(); setTab(t); }} options={[{ value: "due", label: `À décider ${meta.total}` }, { value: "done", label: `Déjà traitées ${handled.total}` }]} />
        </div>
        {tab === "done" ? <Handled handled={handled} /> : meta.total === 0 ? (
          <p className="border-t border-line px-4 py-10 text-center text-sm text-muted-foreground sm:px-5">Rien à décider. Les prochaines fiches arriveront ici, et la cloche vous le dira.</p>
        ) : (
          <>
            <div className={cn("grid items-center gap-x-4 border-t border-line bg-sunken px-4 py-2.5 sm:px-5", COLUMNS)}>
              <SelectAll selection={selection} label="Tout sélectionner sur cette page" />
              <span className="eyebrow">Personne</span>
              <span className="eyebrow @max-3xl:hidden">Pourquoi maintenant</span>
              <span className="eyebrow @max-3xl:hidden">Délai</span>
            </div>
            <ul>{page.data.map((r) => <Due key={r.id} r={r} selection={selection} />)}</ul>
            {meta.last_page > 1 && (
              <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-sm sm:px-5">
                <span className="text-muted-foreground tabular-nums">Page {meta.page} sur {meta.last_page}</span>
                <span className="flex gap-2">
                  {meta.page > 1 && <Link href={`${RETENTION}?page=${meta.page - 1}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "max-lg:h-11")}>Précédentes</Link>}
                  {meta.page < meta.last_page && <Link href={`${RETENTION}?page=${meta.page + 1}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "max-lg:h-11")}>Suivantes</Link>}
                </span>
              </nav>
            )}
          </>
        )}
      </section>

      <DurationsCard durations={page.durations} choices={page.choices} />

      <SelectionBar selection={selection} feminine>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => setAsking("keep")}>Garder</Button>
        <Button size="sm" variant="destructive" disabled={pending} onClick={() => setAsking("anonymize")}>{pending ? "En cours…" : "Anonymiser"}</Button>
      </SelectionBar>

      {asking === "keep" && <Keep chosen={selection.chosen} reasons={page.reasons} back={() => title.current ?? true} onClose={() => setAsking(null)} onSaved={() => { selection.clear(); setAsking(null); }} />}
      {asking === "anonymize" && <Anonymize chosen={selection.chosen} onClose={() => setAsking(null)} onConfirm={anonymize} />}
    </>
  );
}

function Due({ r, selection }: { r: DueRow; selection: ReturnType<typeof useSelection<DueRow>> }) {
  return (
    <li className={cn("relative grid items-center gap-x-4 gap-y-1 border-t border-line px-4 py-3 text-sm sm:px-5", COLUMNS, selection.has(r.id) ? "bg-sunken" : "hover:bg-sunken/60")}>
      <SelectRow selection={selection} id={r.id} name={r.name} />
      <div className="min-w-0">
        <Link href={`/admin/crm/prospects/${r.id}`} className={cn(LINK, "break-words")}>{r.name}</Link>
        <span className="block text-[13px] break-all text-muted-foreground">{r.reach}</span>
      </div>
      <span className="tabular-nums @max-3xl:col-start-2">{r.client ? "Dernier voyage rentré" : "Dernier échange"} le {fullDay(r.since, "short")}</span>
      <span className="@max-3xl:col-start-2"><Chip>{r.client ? "Client" : "Prospect"}, {r.years} ans passés</Chip></span>
    </li>
  );
}

function Handled({ handled }: { handled: RetentionPage["handled"] }) {
  if (handled.total === 0) return <p className="border-t border-line px-4 py-10 text-center text-sm text-muted-foreground sm:px-5">Rien pour l&apos;instant. Chaque réponse donnée à une personne sera notée ici.</p>;
  return (
    <>
      <ul>
        {handled.data.map((h) => (
          <li key={h.id} className={cn("relative grid gap-x-4 gap-y-0.5 border-t border-line px-4 py-3 text-sm sm:px-5 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_14rem]", h.contact_id && "hover:bg-sunken/60")}>
            {h.contact_id ? <Link href={`/admin/crm/prospects/${h.contact_id}`} className={cn(LINK, "break-words")}>{h.name}</Link> : <span className="font-semibold">Une personne effacée</span>}
            <span>{done(h)}</span>
            <span className="text-[13px] text-muted-foreground tabular-nums @3xl:text-right">{fullDay(h.at, "short")}{h.by && `, ${h.by}`}</span>
          </li>
        ))}
      </ul>
      <p className="border-t border-line px-4 py-3 text-[13px] text-muted-foreground sm:px-5">{handled.total > handled.data.length ? `Les ${handled.data.length} dernières. Les autres sont dans le ` : "Sur les 12 derniers mois, comme le "}<Link href="/admin/reglages/journal?jours=365" className="font-medium text-foreground underline underline-offset-4">Journal</Link>.</p>
    </>
  );
}

function Keep({ chosen, reasons, back, onClose, onSaved }: { chosen: DueRow[]; reasons: string[]; back: () => HTMLElement | true; onClose: () => void; onSaved: () => void }) {
  const [people] = useState(chosen);
  const [why, setWhy] = useState("");
  const [late, setLate] = useState(false);
  return (
    <FormDialog
      open
      onClose={onClose}
      finalFocus={back}
      title={`Garder ${count(people.length, "fiche")} un an de plus`}
      submit="Garder un an"
      dirty={false}
      check={() => { setLate(!why); return !!why; }}
      save={async () => {
        const res = await keepRecords(people.map((p) => p.id), why);
        return res.data ? { ok: true } : { error: res.error };
      }}
      onSaved={() => {
        const until = new Date();
        until.setFullYear(until.getFullYear() + 1);
        toast.success(`${count(people.length, "fiche gardée", "fiches gardées")} jusqu'en ${until.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}.`);
        onSaved();
      }}
    >
      <p className="text-sm font-medium">{listNames(people.map((p) => p.name))}</p>
      <fieldset>
        <legend className="mb-1 text-[13px] font-medium">Pour quelle raison ?</legend>
        {reasons.map((r) => (
          <label key={r} className="flex min-h-9 cursor-pointer items-center gap-3 text-sm max-lg:min-h-11">
            <input type="radio" name="raison" checked={why === r} onChange={() => { setWhy(r); setLate(false); }} data-invalid={late ? "" : undefined} className="size-4 accent-foreground" />
            {r}
          </label>
        ))}
        {late && <p role="alert" className="mt-1 text-[13px] text-destructive">Choisissez une raison.</p>}
      </fieldset>
      <p className="text-[13px] text-muted-foreground">La raison est notée dans le journal.</p>
    </FormDialog>
  );
}

function Anonymize({ chosen, onClose, onConfirm }: { chosen: DueRow[]; onClose: () => void; onConfirm: () => void }) {
  const clients = chosen.filter((r) => r.client).length;
  const prospects = chosen.length - clients;
  return (
    <ConfirmDelete title={`Anonymiser ${count(chosen.length, "fiche")} ?`} action="Anonymiser" onClose={onClose} onConfirm={onConfirm}>
      <p className="font-medium text-foreground">{listNames(chosen.map((r) => r.name))}</p>
      <ul className="list-disc space-y-1 pl-5 text-foreground">
        {prospects > 0 && <li>{count(prospects, "prospect")} : tout est effacé.</li>}
        {clients > 0 && <li>{count(clients, "client")} : nom, coordonnées, notes et documents effacés ; voyages et montants gardés pour les rapports.</li>}
      </ul>
      <p className="font-medium text-destructive">Impossible à annuler.</p>
    </ConfirmDelete>
  );
}

function DurationsCard({ durations, choices }: { durations: Durations; choices: RetentionPage["choices"] }) {
  const [values, setValues] = useState(durations);
  const [pending, run] = useTransition();
  const rows = [
    { key: "prospect", label: "Prospect sans nouvelles", after: "dernier échange" },
    { key: "client", label: "Client", after: "retour du dernier voyage" },
    { label: "Passeports", after: "retour du voyage", fixed: "6 mois, automatique" },
    { label: "Journal", after: "action", fixed: "12 mois, automatique" },
  ] as const;

  const save = (next: Durations) => {
    const before = values;
    setValues(next);
    run(async () => {
      try {
        const res = await saveDurations(next);
        if (!res.data) throw new Error(res.error);
        toast.success(`Durée enregistrée. ${res.data.due > 0 ? `${count(res.data.due, "fiche")} à décider.` : "Aucune fiche à décider."}`);
      } catch (e) {
        unstable_rethrow(e);
        setValues(before);
        toast.error((e instanceof Error && !(e instanceof TypeError) && e.message) || FAILED);
      }
    });
  };

  return (
    <section aria-labelledby="durees" className={CARD}>
      <h2 id="durees" className={cn(TITLE, "px-4 py-3.5 sm:px-5")}>Durées de conservation</h2>
      <ul>
        {rows.map((r) => (
          <li key={r.label} className="grid min-h-13 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-t border-line px-4 py-2 text-sm sm:px-5">
            <span className="min-w-0"><span className="block font-semibold">{r.label}</span><span className="block text-[13px] text-muted-foreground">après : {r.after}</span></span>
            {"fixed" in r ? <span className="text-right text-muted-foreground">{r.fixed}</span> : (
              <select aria-label={`Durée : ${r.label}`} value={values[r.key]} disabled={pending} onChange={(e) => save({ ...values, [r.key]: Number(e.target.value) })} className={cn(fieldBase, "h-9 w-auto max-lg:h-11 max-lg:text-base")}>
                {choices[r.key].map((y) => <option key={y} value={y}>{y} ans</option>)}
              </select>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
