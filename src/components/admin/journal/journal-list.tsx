"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { hour } from "@/lib/backup";
import { frDate } from "@/lib/crm-types";
import { dayKey, dayTitle, KINDS, LINK_LABEL, linkHref, type JournalFilters, type JournalLine } from "@/lib/journal";
import { SelectAll, SelectionBar, SelectRow, useSelection } from "@/components/admin/crm/selection";
import { Chip } from "@/components/admin/ds/chip";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";

const TONE = (l: JournalLine) => (l.kind === "suppressions" ? "problem" : "warn");
const said = (l: JournalLine) => l.text.join("");

/** The names stand out; the rest reads as a sentence. */
const Sentence = ({ text }: { text: string[] }) => text.map((t, i) => (i % 2 ? <strong key={i} className="font-semibold">{t}</strong> : t));

function useExport() {
  const [busy, setBusy] = useState(false);
  async function run(body: Partial<JournalFilters> & { ids?: number[] }, done?: () => void) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/admin/reglages/journal/export", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), redirect: "manual" });
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1];
      if (!res.ok || !name) throw new Error(res.headers.get("content-type")?.startsWith("text/plain") ? await res.text() : "");
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement("a"), { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      const n = Number(res.headers.get("x-lines"));
      toast.success(`${n} ligne${n > 1 ? "s" : ""} dans vos téléchargements`, { description: "Cet export est noté dans le journal." });
      done?.();
    } catch (e) {
      toast.error((e instanceof Error && !(e instanceof TypeError) && e.message) || "Le fichier n'est pas arrivé. Réessayez, ou rechargez la page.");
    }
    setBusy(false);
  }
  return { busy, run };
}

export function ExportAll({ filters, total }: { filters: JournalFilters; total: number }) {
  const { busy, run } = useExport();
  return (
    <Button variant="outline" disabled={busy} aria-label={`Exporter en Excel les ${total} lignes affichées par ces choix`} className="max-lg:h-11 max-sm:w-full" onClick={() => run(filters)}>
      <Download aria-hidden />
      {busy ? "Préparation…" : "Exporter en Excel"}
    </Button>
  );
}

export function JournalList({ lines, keeper }: { lines: JournalLine[]; keeper: boolean }) {
  const rows = lines.map((l) => ({ ...l, id: l.ids[0] }));
  const selection = useSelection(rows);
  const [shown, setShown] = useState<JournalLine | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const { busy, run } = useExport();
  const days = [...new Set(rows.map((l) => dayKey(l.at)))];

  return (
    <>
      <div className="@container overflow-hidden rounded-xl border border-line bg-card">
        <div className="flex items-center gap-3 bg-sunken px-3 py-2.5">
          <SelectAll selection={selection} label="Tout choisir sur cette page" />
          <span className="eyebrow">Qui a fait quoi</span>
        </div>
        {days.map((day) => {
          const of = rows.filter((l) => dayKey(l.at) === day);
          return (
            <section key={day} aria-label={dayTitle(of[0].at)}>
              <h2 className="border-t border-line px-3 pt-4 pb-2 text-[13px] font-semibold">{dayTitle(of[0].at)}</h2>
              <ul>
                {of.map((l) => (
                  <li key={l.id} className={cn("relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-t border-line px-3 py-2.5 text-sm @3xl:grid-cols-[auto_3rem_8rem_minmax(0,1fr)_auto]", selection.has(l.id) ? "bg-sunken" : "hover:bg-sunken/60")}>
                    <SelectRow selection={selection} id={l.id} name={`${l.by} ${said(l)}, ${hour(l.at)}`} />
                    <span className="flex gap-2 text-[13px] text-muted-foreground @3xl:contents">
                      <time dateTime={l.at} className="tabular-nums">{hour(l.at)}</time>
                      <span className="truncate font-medium text-foreground @3xl:text-sm">{l.by}</span>
                    </span>
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      className="cursor-pointer text-left text-pretty outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-brand-accent focus-visible:after:ring-inset @max-3xl:col-span-2 @max-3xl:col-start-2 @max-3xl:row-start-2"
                      onClick={(e) => { opener.current = e.currentTarget; setShown(l); }}
                    >
                      <Sentence text={l.text} />
                    </button>
                    <span className="justify-self-end">{l.tag && <Chip tone={TONE(l)}>{l.tag}</Chip>}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <SelectionBar selection={selection} feminine>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => run({ ids: selection.chosen.flatMap((l) => l.ids) }, selection.clear)}>
          <Download className="size-3.5" aria-hidden />
          {busy ? "Préparation…" : "Exporter"}
        </Button>
      </SelectionBar>

      <Dialog open={shown !== null} onOpenChange={(o) => !o && setShown(null)}>
        <DialogContent finalFocus={opener} className={cn(phoneSheet, "max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg")}>
          {shown && <Detail line={shown} keeper={keeper} onClose={() => setShown(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Detail({ line: l, keeper, onClose }: { line: JournalLine; keeper: boolean; onClose: () => void }) {
  const erased = l.items.length === 0 && l.kind === "suppressions" && said(l).includes("fiche client");
  return (
    <>
      <DialogTitle className="pr-10">{KINDS.find((k) => k.value === l.kind)!.label}</DialogTitle>
      <p className="text-base text-pretty"><strong className="font-semibold">{l.by}</strong> <Sentence text={l.text} />.</p>

      {l.changes.length > 0 && (
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="text-left text-[13px] text-muted-foreground">
              <th scope="col" className="w-[30%] pb-1.5 font-medium"><span className="sr-only">Champ</span></th>
              <th scope="col" className="pb-1.5 font-medium">Avant</th>
              <th scope="col" className="pb-1.5 font-medium">Après</th>
            </tr>
          </thead>
          <tbody>
            {l.changes.map(([field, before, after]) => (
              <tr key={field} className="border-t border-line align-top">
                <th scope="row" className="py-2 pr-3 text-left font-normal text-muted-foreground">{field}</th>
                <td className="py-2 pr-3 break-words">{before}</td>
                <td className="py-2 font-medium break-words">{after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {l.items.length > 0 && (
        <ul className="max-h-60 divide-y divide-line overflow-y-auto overscroll-contain rounded-lg border border-line">
          {l.items.map((i, n) => (
            <li key={n} className="flex min-h-11 items-center px-3">
              {i.link ? <Link href={linkHref(i.link)} className="flex min-h-11 flex-1 items-center font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-accent">{i.label}</Link> : i.label}
            </li>
          ))}
        </ul>
      )}

      {l.note && <p className="rounded-lg bg-sunken px-3 py-2.5 break-words whitespace-pre-line">{l.note}</p>}

      {erased && (
        <div className="space-y-2 rounded-lg bg-sunken px-3 py-2.5">
          {l.link ? <p>Cette fiche a été remise depuis une sauvegarde.</p> : <p>Le nom n&apos;est pas gardé ici : une personne effacée l&apos;est aussi du journal.</p>}
          {l.recover_until && (
            <p>
              Supprimée par erreur ? Elle est dans les sauvegardes jusqu&apos;au {frDate(l.recover_until)}.{" "}
              {keeper ? <Link href="/admin/reglages/sauvegardes" className="font-medium underline underline-offset-4">La remettre</Link> : "L'administrateur technique peut la remettre."}
            </p>
          )}
        </div>
      )}

      <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div><dt className="text-[13px] text-muted-foreground">Quand</dt><dd>{dayTitle(l.at)}, {hour(l.at)}</dd></div>
        {l.ip && l.by !== "Automatique" && l.by !== "Le site" && <div><dt className="text-[13px] text-muted-foreground">Adresse IP</dt><dd className="break-all">{l.ip}</dd></div>}
      </dl>

      <DialogFooter>
        {l.link && <Link href={linkHref(l.link)} className={cn(buttonVariants({ variant: "outline" }), "max-sm:h-11")}>{LINK_LABEL[l.link.type]}</Link>}
        <Button autoFocus onClick={onClose}>Fermer</Button>
      </DialogFooter>
    </>
  );
}
