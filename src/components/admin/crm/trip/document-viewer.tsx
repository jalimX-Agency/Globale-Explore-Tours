"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeftRight, Check, ChevronLeft, ChevronRight, Download, ExternalLink, RotateCw, Send, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";
import { frDate, type DocumentType, type TripDocument } from "@/lib/crm-types";
import { DOCUMENT_TYPES, fileHref, firstNameOf, groupOf, passportsGoneOn, sizeText, travelerLabel, tripPath } from "@/lib/documents";
import { frDay } from "@/lib/quote";
import { UploadError } from "@/lib/upload";
import { changeDocuments, saveDocuments, updateDocument } from "@/app/admin/(crm)/crm/dossiers/documents-actions";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";
import { Label } from "../inline-editor";
import { SELECT } from "./add-documents";
import { TravelerForm, type TravelerDraft } from "./travelers";
import type { TripApi } from "./use-trip";
import { sendFile, typesFor } from "./use-uploads";

export const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

const ON_DARK = "text-white hover:bg-white/15 hover:text-white focus-visible:ring-white focus-visible:ring-offset-0 max-lg:size-11";

function Photo({ src, name }: { src: string; name: string }) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [turns, setTurns] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [at, setAt] = useState("50% 50%");
  const aside = turns % 2 === 1;

  function follow(e: React.PointerEvent | React.MouseEvent) {
    const box = e.currentTarget.getBoundingClientRect();
    setAt(`${((e.clientX - box.left) / box.width) * 100}% ${((e.clientY - box.top) / box.height) * 100}%`);
  }

  if (state === "failed") {
    return (
      <div role="alert" className="grid h-full place-content-center justify-items-center gap-3 p-6 text-center">
        <p>La photo ne s&apos;ouvre pas.</p>
        <Button variant="outline" onClick={() => { setState("loading"); setAttempt(attempt + 1); }}>Réessayer</Button>
      </div>
    );
  }
  return (
    <>
      {/* The buttons do the same for the keyboard. */}
      <div onClick={(e) => { follow(e); setZoom(!zoom); }} onPointerMove={(e) => zoom && follow(e)}
        className={cn("absolute inset-0 overflow-hidden [container-type:size]", zoom ? "cursor-zoom-out touch-none" : "cursor-zoom-in")}>
        <div className="relative size-full" style={zoom ? { transform: "scale(2.5)", transformOrigin: at } : undefined}>
          {/* A private file behind the person's own session: the image optimizer must never keep a copy. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={attempt} src={attempt ? `${src}?essai=${attempt}` : src} alt={name} draggable={false} onLoad={() => setState("ready")} onError={() => setState("failed")}
            className="absolute top-1/2 left-1/2 max-w-none object-contain p-3 sm:p-6" style={{ width: aside ? "100cqh" : "100cqw", height: aside ? "100cqw" : "100cqh", transform: `translate(-50%, -50%) rotate(${turns * 90}deg)` }} />
        </div>
      </div>
      {state === "loading" && <p role="status" className="absolute inset-0 grid place-content-center text-muted-foreground">Ouverture…</p>}
      <div className="absolute right-3 bottom-3 flex gap-1.5">
        <Button size="icon" variant="outline" className="bg-card max-lg:size-11" aria-label="Tourner la photo" onClick={() => setTurns(turns + 1)}><RotateCw aria-hidden /></Button>
        <Button size="icon" variant="outline" className="bg-card max-lg:size-11" aria-pressed={zoom} aria-label="Agrandir la photo" onClick={() => { setAt("50% 50%"); setZoom(!zoom); }}>{zoom ? <ZoomOut aria-hidden /> : <ZoomIn aria-hidden />}</Button>
      </div>
    </>
  );
}

export function Preview({ src, d }: { src: string; d: Pick<TripDocument, "name" | "ext"> }) {
  if (d.ext !== "pdf") return <Photo src={src} name={d.name} />;
  // Phones do not show a PDF inside a page: it opens in their own reader.
  if (window.innerWidth >= 1024 && navigator.pdfViewerEnabled !== false) return <iframe src={src} title={d.name} className="absolute inset-0 size-full" />;
  return (
    <div className="grid h-full place-content-center justify-items-center gap-3 p-6 text-center">
      <p className="font-medium">{d.name}</p>
      <a href={src} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}><ExternalLink aria-hidden />Ouvrir le PDF</a>
    </div>
  );
}

/** What the document is. Each field is kept as soon as the person pauses or leaves it. */
function About({ api, d, admin }: { api: TripApi; d: TripDocument; admin: boolean }) {
  const { trip, apply } = api;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [initial] = useState(d.name);
  const kept = useRef(d.name);
  const field = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  // A passport belongs to someone: the type is kept back until we know who.
  const [waiting, setWaiting] = useState(false);

  async function save(values: Parameters<typeof updateDocument>[2]) {
    setState("saving");
    setError(null);
    const res = await apply(() => updateDocument(trip.id, d.id, values));
    setState(res.trip ? "saved" : "idle");
    if (!res.trip) setError(res.error);
    return !!res.trip;
  }

  async function saveName(value: string) {
    clearTimeout(timer.current);
    const name = value.trim();
    if (!name) return setError("Donnez un nom au document.");
    if (name === kept.current) return setError(null);
    const before = kept.current;
    kept.current = name;
    if (!(await save({ name })) && kept.current === name) kept.current = before;
  }

  function pickType(type: DocumentType) {
    if (type === "passeport" && d.traveler_id === null) return setWaiting(true);
    setWaiting(false);
    if (type !== d.type) save({ type });
  }

  const passport = waiting || d.type === "passeport";
  return (
    <div className="grid gap-3">
      <Label text="Nom du document">
        <Input ref={field} defaultValue={initial} maxLength={150} aria-invalid={error === "Donnez un nom au document."} onChange={(e) => { clearTimeout(timer.current); const v = e.target.value; timer.current = setTimeout(() => v.trim() && saveName(v), 900); }} onBlur={(e) => saveName(e.target.value)} />
      </Label>
      <div className="grid grid-cols-2 items-start gap-3">
        <Label text="Type">
          <select value={waiting ? "passeport" : d.type} className={SELECT} onChange={(e) => pickType(e.target.value as DocumentType)}>
            {typesFor(admin).map((t) => <option key={t} value={t}>{DOCUMENT_TYPES[t].label}</option>)}
          </select>
        </Label>
        <Label text="Pour">
          <select value={d.traveler_id ?? ""} className={SELECT} aria-invalid={waiting} onChange={(e) => {
            const traveler_id = e.target.value ? Number(e.target.value) : null;
            setWaiting(false);
            if (!waiting || !traveler_id) return void save({ traveler_id });
            // A name that only said the old type would now be wrong.
            const name = kept.current === DOCUMENT_TYPES[d.type].label ? `Passeport de ${firstNameOf(trip, traveler_id)}` : kept.current;
            kept.current = name;
            if (field.current) field.current.value = name;
            save({ type: "passeport", traveler_id, name });
          }}>
            {(!passport || d.traveler_id === null) && <option value="" disabled={passport}>{passport ? "De qui ?" : "Tous les voyageurs"}</option>}
            {trip.travelers.map((t) => <option key={t.id} value={t.id}>{travelerLabel(trip, t.id)}</option>)}
          </select>
          {waiting && <span role="alert" className="text-[13px] text-destructive">À qui est ce passeport ?</span>}
        </Label>
      </div>
      {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
      <p role="status" className="-my-1 flex min-h-5 items-center gap-1 text-[13px]">{state === "saving" ? "Enregistrement…" : state === "saved" ? <><Check aria-hidden className="size-3.5 text-money" />Enregistré</> : ""}</p>
    </div>
  );
}

/** The document on one side, what to do with it on the other. */
export function DocumentViewer({ api, documents, id, admin, onShow, onSend, finalFocus }: {
  api: TripApi;
  /** In the order of the page. */
  documents: TripDocument[];
  id: number | null;
  admin: boolean;
  onShow: (id: number | null) => void;
  /** Missing when this client cannot be written to. */
  onSend?: (ids: number[]) => void;
  finalFocus: () => HTMLElement | true;
}) {
  const { trip, apply, say } = api;
  const picker = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<Record<number, TravelerDraft>>({});
  const [work, setWork] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [getting, setGetting] = useState(false);
  const at = documents.findIndex((d) => d.id === id);
  const d = documents[at];

  function go(to: number | null) {
    if (work) return;
    setError(null);
    onShow(to);
  }

  async function replace(file: File) {
    setError(null);
    setWork("Envoi…");
    const uid = crypto.randomUUID();
    try {
      const sent = await sendFile(tripPath(trip.id), uid, file, (share) => setWork(`Envoi… ${Math.round(share * 100)}\u00a0%`), new AbortController().signal);
      const res = await apply(() => saveDocuments(trip.id, [{ uid, size: sent.size, name: d.name, type: d.type, traveler_id: d.traveler_id }], d.id));
      if (!res.trip) return setError(res.error);
      const fresh = res.trip.document_ids![0];
      onShow(fresh);
      say(`Fichier remplacé.${d.sent_at || d.client_has_old ? " Le client a encore l'ancien." : ""}`, res, async () => {
        const back = await changeDocuments(trip.id, { delete: [fresh], restore: [d.id] });
        if (back.trip) onShow(null);
        return back;
      });
    } catch (e) {
      setError(e instanceof UploadError ? e.message : "L'envoi a échoué. Réessayez.");
    } finally {
      setWork(null);
    }
  }

  async function remove() {
    setWork("Suppression…");
    const res = await apply(() => changeDocuments(trip.id, { delete: [d.id] }));
    setWork(null);
    if (!res.trip) return setError(res.error);
    onShow(null);
    say(`« ${d.name} » supprimé.`, res, () => changeDocuments(trip.id, { restore: [d.id] }));
  }

  const group = d && groupOf(d);
  const owner = d?.type === "passeport" ? trip.travelers.find((t) => t.id === d.traveler_id) : undefined;
  const gone = passportsGoneOn(trip);
  const src = d && fileHref(trip.id, d);

  return (
    <Dialog open={!!d} onOpenChange={(open, e) => !open && e.reason !== "outside-press" && go(null)}>
      <DialogContent showCloseButton={false} finalFocus={finalFocus}
        onKeyDown={(e) => {
          if ((e.target as HTMLElement).matches("input, select, textarea") || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
          const to = documents[at + (e.key === "ArrowLeft" ? -1 : 1)];
          if (to) go(to.id);
        }}
        className={cn(TOUCH, "inset-0 flex h-dvh w-full max-w-none translate-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:max-w-none")}
      >
        {d && (
          <>
            <div className="flex items-center gap-1 bg-foreground py-2 pr-2 pl-4 text-background sm:pl-5">
              <DialogTitle className="min-w-0 flex-1 truncate leading-snug">{d.name}</DialogTitle>
              <span className="mr-1 text-[13px] whitespace-nowrap text-white/70 tabular-nums">{at + 1} sur {documents.length}</span>
              <Button size="icon" variant="ghost" className={ON_DARK} aria-label="Document précédent" disabled={at === 0 || !!work} onClick={() => go(documents[at - 1].id)}><ChevronLeft aria-hidden /></Button>
              <Button size="icon" variant="ghost" className={ON_DARK} aria-label="Document suivant" disabled={at === documents.length - 1 || !!work} onClick={() => go(documents[at + 1].id)}><ChevronRight aria-hidden /></Button>
              <Button size="icon" variant="ghost" className={ON_DARK} aria-label="Fermer" autoFocus onClick={() => go(null)}><X aria-hidden /></Button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              <div className="relative h-[42dvh] shrink-0 bg-sunken lg:h-auto lg:flex-1"><Preview key={d.id} src={src} d={d} /></div>
              <div key={d.id} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto border-line bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-lg:border-t sm:p-5 lg:w-[400px] lg:flex-none lg:border-l">
                {owner && (
                  <section aria-labelledby="recopier" className="border-b border-line pb-5">
                    <h3 id="recopier" className="mb-1 text-base font-semibold">Recopier dans la fiche de {firstNameOf(trip, owner.id)}</h3>
                    <TravelerForm panel key={owner.id} api={api} traveler={owner} readOnly={false} drafts={drafts[owner.id] ?? {}}
                      onDraft={(field, value) => setDrafts((all) => {
                        const mine = { ...all[owner.id], [field]: value };
                        if (value === undefined) delete mine[field];
                        return { ...all, [owner.id]: mine };
                      })} />
                  </section>
                )}
                <About api={api} d={d} admin={admin} />
                <p className="text-[13px] text-muted-foreground tabular-nums">
                  {d.ext.toUpperCase()}, {sizeText(d.size)}. Ajouté le {frDate(d.added_at)}{d.added_by ? ` par ${d.added_by}` : ""}.
                  {d.sent_at && ` Envoyé le ${frDate(d.sent_at)}.`}
                  {d.client_has_old && !d.sent_at && " Le client a encore l'ancien fichier."}
                  {group === "passport" && ` Chaque ouverture est notée dans l'historique.${gone ? ` La copie s'efface seule le ${frDay(gone)}.` : ""}`}
                  {group === "internal" && " Il ne peut pas partir par email."}
                </p>
                {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
                <div className="grid grid-cols-2 gap-2">
                  {group === "client" && onSend && <Button className="col-span-2" disabled={!!work} onClick={() => onSend([d.id])}><Send aria-hidden />{d.sent_at ? "Renvoyer au client" : "Envoyer au client"}</Button>}
                  <a href={`${src}?telecharger`} download onClick={() => { setGetting(true); setTimeout(() => setGetting(false), 3000); }} className={cn(buttonVariants({ variant: "outline" }), "max-lg:min-h-11 px-2", !d.can_delete && "col-span-2")}><Download aria-hidden />{getting ? "En cours…" : "Télécharger"}</a>
                  {d.can_delete && (
                    <>
                      <Button variant="outline" className="px-2" disabled={!!work} onClick={() => picker.current?.click()}><ArrowLeftRight aria-hidden />{work ?? "Remplacer"}</Button>
                      <Button variant="ghost" className="col-span-2 text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={!!work} onClick={() => remove().catch(() => toast.error("Le CRM n'a pas répondu. Réessayez."))}><Trash2 aria-hidden />Supprimer</Button>
                    </>
                  )}
                </div>
                <input ref={picker} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) replace(f); }} />
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
