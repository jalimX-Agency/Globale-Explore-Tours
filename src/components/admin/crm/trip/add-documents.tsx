"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { RotateCw, X } from "lucide-react";
import type { DocumentType } from "@/lib/crm-types";
import { DOCUMENT_TYPES, documentName, firstNameOf, sizeText, travelerLabel } from "@/lib/documents";
import { isPdf } from "@/lib/upload";
import { count } from "@/lib/trip";
import { changeDocuments, saveDocuments } from "@/app/admin/(crm)/crm/dossiers/documents-actions";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { fieldBase } from "@/components/admin/ui/field";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { Problem } from "../quote/quote-parts";
import type { TripApi } from "./use-trip";
import { typesFor, type Uploads } from "./use-uploads";

export const SELECT = cn(fieldBase, "h-9 max-lg:h-11 max-lg:text-base");

export function Thumb({ ext, className }: { ext: string; className?: string }) {
  return (
    <span aria-hidden className={cn("grid h-10 w-8 shrink-0 place-items-center rounded border border-line text-[10px] font-semibold uppercase", ext === "pdf" ? "bg-card" : "bg-sunken", className)}>{ext}</span>
  );
}

export const extOf = (f: File) => (isPdf(f) ? "pdf" : (/\.(\w{3,4})$/.exec(f.name)?.[1] ?? "jpg").toLowerCase().replace("jpeg", "jpg"));

/** What each file is, and for whom. They are already on their way: only this is left to say. */
export function AddDocuments({ api, uploads, admin, finalFocus }: { api: TripApi; uploads: Uploads; admin: boolean; finalFocus: () => HTMLElement | true }) {
  const { trip, apply, say } = api;
  const { entries } = uploads;
  const form = useRef<HTMLFormElement>(null);
  const [checked, setChecked] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const good = entries.filter((e) => !e.error);

  function close() {
    uploads.clear();
    setChecked(false);
    setLeaving(false);
    setError(null);
  }

  function ask() {
    if (busy) return;
    if (leaving) setLeaving(false);
    else if (good.length) setLeaving(true);
    else close();
  }

  const wrong = (e: (typeof entries)[number]) => ({
    type: checked && !e.type ? "Choisissez un type." : undefined,
    traveler: checked && e.type === "passeport" && e.traveler === null ? "À qui est ce passeport ?" : undefined,
  });

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    if (busy || leaving || !good.length) return;
    setError(null);
    if (good.some((e) => !e.type || (e.type === "passeport" && e.traveler === null))) {
      flushSync(() => setChecked(true));
      return form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
    }
    setBusy(true);
    await uploads.settled();
    const ready = uploads.now().filter((e) => !e.error);
    if (ready.length < good.length) {
      setBusy(false);
      return setError("Un fichier n'est pas arrivé. Réessayez-le, ou retirez-le de la liste.");
    }
    const left = uploads.now().length - ready.length;
    const res = await apply(() => saveDocuments(trip.id, ready.map((e) => ({
      uid: e.uid,
      size: e.file.size,
      type: e.type as DocumentType,
      name: documentName(e.file.name, e.type as DocumentType, e.traveler === null ? null : firstNameOf(trip, e.traveler)),
      traveler_id: e.traveler,
    }))));
    setBusy(false);
    if (!res.trip) return setError(res.error);
    const ids = res.trip.document_ids!;
    close();
    say(`${count(ready.length, "document")} ajouté${ready.length > 1 ? "s" : ""}.${left ? ` ${count(left, "fichier")} laissé${left > 1 ? "s" : ""} de côté.` : ""}`, res, () => changeDocuments(trip.id, { delete: ids }));
  }

  return (
    <Dialog open={entries.length > 0} onOpenChange={(open, d) => !open && d.reason !== "outside-press" && ask()}>
      <DialogContent finalFocus={finalFocus} className={cn(phoneSheet, TOUCH, "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-3xl")}>
        <form ref={form} noValidate onSubmit={save} aria-busy={busy} className="grid min-w-0 gap-4">
          <div className="pr-10">
            <DialogTitle>Ranger {count(entries.length, "fichier")}</DialogTitle>
            <p className="mt-1.5 text-muted-foreground">Vérifiez le type et la personne. Le reste est déjà fait.</p>
          </div>
          <ul className="-my-1 divide-y divide-line">
            {entries.map((e) => {
              const why = wrong(e);
              const id = `file-${e.uid}`;
              return (
                <li key={e.uid} className="grid grid-cols-[2rem_minmax(0,1fr)_2.25rem] items-start gap-x-3 gap-y-2.5 py-3 sm:grid-cols-[2rem_minmax(0,1fr)_10rem_11rem_2.25rem]">
                  <Thumb ext={extOf(e.file)} />
                  <div className="min-w-0">
                    <p className="truncate font-medium" title={e.file.name}>{e.file.name}</p>
                    <p className="text-[13px] text-muted-foreground tabular-nums">{sizeText(e.file.size)}{!e.error && (e.progress < 1 ? ` · ${Math.round(e.progress * 100)}\u00a0%` : " · reçu")}</p>
                    {e.error ? <p role="alert" className="text-[13px] text-destructive">{e.error}</p> : e.progress < 1 && (
                      <div role="progressbar" aria-label={`Envoi de ${e.file.name}`} aria-valuenow={Math.round(e.progress * 100)} className="mt-1.5 h-1 overflow-hidden rounded-full bg-sunken">
                        <div className="h-full origin-left bg-foreground transition-transform motion-reduce:transition-none" style={{ transform: `scaleX(${e.progress})` }} />
                      </div>
                    )}
                  </div>
                  {e.error ? (
                    <div className="max-sm:order-1 max-sm:col-span-2 max-sm:col-start-2 max-sm:empty:hidden sm:col-span-2">
                      {e.retry && <Button type="button" variant="outline" disabled={busy} onClick={() => { setError(null); uploads.retry(e.uid); }}><RotateCw aria-hidden />Réessayer</Button>}
                    </div>
                  ) : (
                    <div className="contents max-sm:order-1 max-sm:col-span-3 max-sm:grid max-sm:grid-cols-2 max-sm:gap-2.5">
                      <div>
                        <select aria-label={`Type de ${e.file.name}`} value={e.type} disabled={busy} aria-invalid={!!why.type} aria-describedby={why.type && `${id}-type`} className={SELECT}
                          onChange={(ev) => uploads.set(e.uid, { type: ev.target.value as DocumentType })}>
                          <option value="" disabled>Choisir le type</option>
                          {typesFor(admin).map((t) => <option key={t} value={t}>{DOCUMENT_TYPES[t].label}</option>)}
                        </select>
                        {why.type && <p id={`${id}-type`} className="mt-1 text-[13px] text-destructive">{why.type}</p>}
                      </div>
                      <div>
                        <select aria-label={`Personne pour ${e.file.name}`} value={e.traveler ?? ""} disabled={busy} aria-invalid={!!why.traveler} aria-describedby={why.traveler && `${id}-who`} className={SELECT}
                          onChange={(ev) => uploads.set(e.uid, { traveler: ev.target.value ? Number(ev.target.value) : null })}>
                          <option value="">{e.type === "passeport" ? "De qui ?" : "Tous les voyageurs"}</option>
                          {trip.travelers.map((t) => <option key={t.id} value={t.id}>{travelerLabel(trip, t.id)}</option>)}
                        </select>
                        {why.traveler && <p id={`${id}-who`} className="mt-1 text-[13px] text-destructive">{why.traveler}</p>}
                      </div>
                    </div>
                  )}
                  <Button type="button" size="icon" variant="ghost" className="max-lg:min-w-11 max-sm:col-start-3 max-sm:row-start-1 max-sm:-mr-2 sm:col-start-5" disabled={busy} aria-label={`Retirer ${e.file.name}`}
                    onClick={() => (entries.length > 1 ? uploads.remove(e.uid) : close())}><X aria-hidden /></Button>
                </li>
              );
            })}
          </ul>
          <Problem>{error}</Problem>
          <DialogFooter className="sticky -bottom-5 z-10 bg-card max-sm:flex-row max-sm:flex-wrap max-sm:[&>button]:flex-1">
            {leaving ? (
              <>
                <p role="alert" className="font-medium max-sm:w-full sm:mr-auto sm:self-center">Abandonner ces fichiers ?</p>
                <Button type="button" variant="outline" onClick={close}>Abandonner</Button>
                <Button type="button" autoFocus onClick={() => setLeaving(false)}>Continuer</Button>
              </>
            ) : (
              <>
                <Button type="button" variant="outline" disabled={busy} onClick={ask}>Annuler</Button>
                <Button type="submit" disabled={busy || !good.length}>
                  {busy ? (good.some((e) => e.progress < 1) ? "Envoi des fichiers…" : "Enregistrement…") : good.length > 1 ? `Enregistrer ${good.length} documents` : "Enregistrer le document"}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
