"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, Plus, Send, Trash2 } from "lucide-react";
import { frDate, type RecordPaper, type TripDocument, type TripTraveler } from "@/lib/crm-types";
import { DOCUMENT_TYPES, fileHref, firstNameOf, groupOf, passportMissing, passportsGoneOn, toCopy, travelerLabel, tripPath } from "@/lib/documents";
import { frDay } from "@/lib/quote";
import { download, UploadError } from "@/lib/upload";
import { count, daysTo } from "@/lib/trip";
import { changeDocuments, moveFromRecord, saveDocuments } from "@/app/admin/(crm)/crm/dossiers/documents-actions";
import { Button } from "@/components/admin/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/admin/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { SelectionBar, SelectRow, type useSelection } from "../selection";
import { AddDocuments, Thumb } from "./add-documents";
import { ACCEPT, DocumentViewer } from "./document-viewer";
import type { TripApi } from "./use-trip";
import { sendFile, typesFor, useUploads } from "./use-uploads";

const ROW = "relative grid min-h-14 items-center gap-x-3 border-t border-line px-4 py-2 sm:px-5";
const WARN = "font-semibold text-[var(--color-status-warning-text)]";

function status(d: TripDocument, owner?: TripTraveler) {
  if (d.type === "facture") return "Direction seulement";
  if (d.type === "passeport") return owner && toCopy(owner) ? <span className={WARN}>À recopier</span> : "Recopié";
  if (groupOf(d) === "internal") return null;
  return d.sent_at ? `Envoyé le ${frDate(d.sent_at).slice(0, 5)}` : <span className="font-medium text-foreground">{d.client_has_old ? "Nouveau fichier, pas envoyé" : "Pas encore envoyé"}</span>;
}

/** The papers of a trip: what the client receives, the passports, and what stays inside the agency. */
export function Documents({ api, admin, selection, picker, onAsk, onSend, onViewed }: {
  api: TripApi;
  admin: boolean;
  selection: ReturnType<typeof useSelection<TripDocument>>;
  /** The page's next step opens the same file picker. */
  picker: React.RefObject<HTMLInputElement | null>;
  /** Missing when this client cannot be written to. */
  onAsk?: () => void;
  onSend?: (ids: number[]) => void;
  /** The viewer writes in the travelers' records: the page shows them again. */
  onViewed: () => void;
}) {
  const { trip, apply, say } = api;
  const documents = trip.documents ?? [];
  const uploads = useUploads({ path: tripPath(trip.id), travelers: trip.travelers, types: typesFor(admin) });
  const title = useRef<HTMLHeadingElement>(null);
  const passPicker = useRef<HTMLInputElement>(null);
  const passFor = useRef<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [view, setView] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The passport on its way, by traveler. */
  const [passes, setPasses] = useState<Record<number, { share?: number; error?: string }>>({});
  const ready = trip.documents_ready !== false;
  const ended = trip.status === "termine" || trip.status === "annule";

  const own = (d: TripDocument) => trip.travelers.find((t) => t.id === d.traveler_id);
  const client = documents.filter((d) => groupOf(d) === "client");
  const internal = documents.filter((d) => groupOf(d) === "internal");
  const passports = trip.travelers.flatMap((t) => documents.filter((d) => d.type === "passeport" && d.traveler_id === t.id));
  const lost = documents.filter((d) => d.type === "passeport" && !own(d));
  const ordered = [...client, ...passports, ...lost, ...internal];
  const gone = passportsGoneOn(trip);
  // Already on the client's record: nothing to ask for, one tap brings it here.
  const waiting = trip.on_record ?? [];
  const held = (t: TripTraveler) => waiting.find((p) => p.type === "passeport" && p.traveler_id === t.id);
  const spare = waiting.filter((p) => p.type !== "passeport" || p.traveler_id === null);
  const firstHeld = trip.travelers.map(held).find(Boolean) ?? spare[0];
  const erased = ended && !!gone && daysTo(gone) <= 0 && !passports.length;

  function add(files: File[]) {
    toast.dismiss("trip");
    uploads.add(files);
  }

  // Files can be dropped anywhere on the page, or a screenshot pasted.
  const receive = useRef<(files: File[]) => void>(() => {});
  useEffect(() => {
    receive.current = (files) => {
      if (!files.length || view !== null) return;
      if (!uploads.entries.length && document.querySelector("[role=dialog]")) return; // another window has the floor
      add(files);
    };
  });
  useEffect(() => {
    if (!ready) return;
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    let depth = 0;
    const enter = (e: DragEvent) => { if (has(e)) { depth++; setOver(!document.querySelector("[role=dialog]")); } };
    const leave = (e: DragEvent) => { if (has(e) && --depth <= 0) { depth = 0; setOver(false); } };
    const hold = (e: DragEvent) => { if (has(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!has(e)) return;
      e.preventDefault(); // otherwise the browser leaves the page to show the file
      depth = 0;
      setOver(false);
      receive.current([...e.dataTransfer!.files]);
    };
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea")) return;
      receive.current([...(e.clipboardData?.files ?? [])]);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", hold);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", hold);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", paste);
    };
  }, [ready]);

  function show(id: number | null) {
    if (id !== null && view === null) {
      opener.current = document.activeElement as HTMLElement | null;
      toast.dismiss("trip"); // its "Défaire" could take away what is being looked at
    }
    setView(id);
    if (id === null) onViewed();
  }

  /** One passport for one person: nothing to ask, it opens at once to be copied. */
  async function addPassport(traveler: number, file: File) {
    const put = (v?: { share?: number; error?: string }) => setPasses((all) => {
      const next = { ...all };
      if (v) next[traveler] = v;
      else delete next[traveler];
      return next;
    });
    put({ share: 0 });
    const uid = crypto.randomUUID();
    try {
      const sent = await sendFile(tripPath(trip.id), uid, file, (share) => put({ share }), new AbortController().signal);
      const res = await apply(() => saveDocuments(trip.id, [{ uid, size: sent.size, type: "passeport", name: `Passeport de ${firstNameOf(trip, traveler)}`, traveler_id: traveler }]));
      if (!res.trip) return put({ error: res.error });
      put();
      opener.current = null;
      setView(res.trip.document_ids![0]);
    } catch (e) {
      put({ error: e instanceof UploadError ? e.message : "L'envoi a échoué. Réessayez." });
    }
  }

  async function take(p: RecordPaper, traveler: number | null) {
    setBusy(true);
    const res = await apply(() => moveFromRecord(trip.id, { take: p.id, traveler_id: traveler }));
    setBusy(false);
    if (!res.trip) return void toast.error(res.error);
    title.current?.focus({ preventScroll: true });
    say(p.type === "passeport" ? "Passeport rangé dans le dossier." : `« ${p.name} » rangé dans le dossier.`, res, () => moveFromRecord(trip.id, { give_back: p.id }));
  }

  async function bulkDownload() {
    const chosen = selection.chosen;
    toast.dismiss("trip"); // the "Défaire" of what came before must not look like this one's
    setBusy(true);
    try {
      await download(chosen.map((d) => fileHref(trip.id, d)));
      toast.success(`${count(chosen.length, "document")} téléchargé${chosen.length > 1 ? "s" : ""}.`);
    } catch {
      toast.error("Le téléchargement a échoué. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  async function bulkRemove() {
    const { ids, chosen } = selection;
    setBusy(true);
    const res = await apply(() => changeDocuments(trip.id, { delete: ids }));
    setBusy(false);
    if (!res.trip) return void toast.error(res.error);
    selection.clear();
    title.current?.focus({ preventScroll: true });
    say(ids.length > 1 ? `${ids.length} documents supprimés.` : `« ${chosen[0].name} » supprimé.`, res, () => changeDocuments(trip.id, { restore: ids }));
  }

  const row = (d: TripDocument) => (
    <li key={d.id} className={cn(ROW, "grid-cols-[1.125rem_2rem_minmax(0,1fr)] has-[button:hover]:bg-background sm:grid-cols-[1.125rem_2rem_minmax(0,1fr)_auto]", selection.has(d.id) && "bg-sunken")}>
      <SelectRow selection={selection} id={d.id} name={d.name} className="max-sm:row-span-2" />
      <Thumb ext={d.ext} className="max-sm:row-span-2" />
      <div className="min-w-0">
        <button type="button" onClick={() => show(d.id)} className="block max-w-full cursor-pointer truncate rounded-sm text-left text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-brand-accent focus-visible:after:ring-inset">{d.name}</button>
        <p className="truncate text-[13px] text-muted-foreground tabular-nums">
          {d.type === "passeport" ? "" : `${DOCUMENT_TYPES[d.type].label}${d.traveler_id ? ` de ${firstNameOf(trip, d.traveler_id)}` : groupOf(d) === "client" ? " pour tous" : ""} · `}
          {d.type === "passeport" ? (d.from_record ? "Reçu, venu de sa fiche" : "Ajouté le ") : "ajouté le "}{!(d.type === "passeport" && d.from_record) && frDate(d.added_at).slice(0, 5)}
        </p>
      </div>
      <span className="text-[13px] text-muted-foreground tabular-nums max-sm:col-start-3 sm:text-right">{status(d, own(d))}</span>
    </li>
  );

  const missing = (t: TripTraveler) => {
    const pass = passes[t.id];
    const name = firstNameOf(trip, t.id);
    const here = held(t);
    if (here && !pass) {
      return (
        <li key={t.id} className={cn(ROW, "grid-cols-[2rem_minmax(0,1fr)_auto] sm:pl-[3.125rem]")}>
          <Thumb ext={here.ext} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">Passeport de {name}</p>
            <p className="text-[13px] text-muted-foreground">Déjà sur sa fiche client</p>
          </div>
          <Button variant={here === firstHeld ? "default" : "outline"} disabled={busy} aria-label={`Utiliser le passeport de ${travelerLabel(trip, t.id)}`} onClick={() => take(here, t.id)}>Utiliser</Button>
        </li>
      );
    }
    return (
      <li key={t.id} className={cn(ROW, "grid-cols-[2rem_minmax(0,1fr)_auto] sm:pl-[3.125rem]")}>
        <span aria-hidden className="h-10 w-8 rounded border border-dashed border-line-strong" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">Passeport de {name}</p>
          {pass?.error ? <p role="alert" className="text-[13px] text-destructive">{pass.error}</p>
            : <p role="status" className="text-[13px] text-muted-foreground tabular-nums">{pass ? `Envoi… ${Math.round((pass.share ?? 0) * 100)}\u00a0%` : t.passport_expires_on ? "Pas de copie, la date est déjà notée" : "Pas encore reçu"}</p>}
        </div>
        <Button variant="outline" disabled={!!pass && !pass.error} aria-label={`Ajouter le passeport de ${travelerLabel(trip, t.id)}`} onClick={() => { passFor.current = t.id; passPicker.current?.click(); }}>Ajouter</Button>
      </li>
    );
  };

  const heading = (text: string, more?: React.ReactNode) => (
    <div className="flex min-h-11 items-center justify-between gap-3 border-t border-line bg-background px-4 sm:px-5">
      <h3 className="eyebrow">{text}</h3>
      {more}
    </div>
  );

  const sendable = selection.chosen.filter((d) => groupOf(d) === "client");
  const kept = selection.chosen.length - sendable.length;
  const locked = selection.chosen.some((d) => !d.can_delete);
  const back = () => (opener.current?.isConnected ? opener.current : title.current ?? true);

  return (
    <div className="flex flex-col gap-3">
      <section aria-labelledby="documents" className="overflow-clip rounded-xl border border-line bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
          <div>
            <h2 id="documents" ref={title} tabIndex={-1} className="font-display text-[17px] leading-tight font-medium outline-none">Documents</h2>
            <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">{documents.length ? count(documents.length, "document") : "Aucun document pour ce voyage"}</p>
          </div>
          {ready && <Button variant="outline" onClick={() => picker.current?.click()}><Plus aria-hidden />Ajouter</Button>}
        </div>

        {!ready && <p className="border-t border-line px-4 py-3.5 text-sm text-muted-foreground sm:px-5">Le stockage privé des documents n&apos;est pas encore branché. L&apos;ajout sera possible dès qu&apos;il le sera.</p>}
        {ready && !documents.length && !erased && (
          <button type="button" onClick={() => picker.current?.click()} className="mx-4 mb-4 grid w-[calc(100%-2rem)] cursor-pointer justify-items-center gap-1 rounded-lg border border-dashed border-line-strong px-4 py-7 text-center text-sm outline-none hover:border-foreground hover:bg-background focus-visible:ring-2 focus-visible:ring-brand-accent sm:mx-5 sm:w-[calc(100%-2.5rem)]">
            <span className="text-base font-semibold"><span className="lg:hidden">Ajoutez vos fichiers ou une photo</span><span className="max-lg:hidden">Glissez les fichiers ici</span></span>
            <span className="text-muted-foreground">Billets, vouchers, passeports, contrat. PDF ou photo, 15 Mo au plus.<span className="max-lg:hidden"> Vous pouvez aussi coller une capture.</span></span>
          </button>
        )}

        {client.length > 0 && <>{heading("Pour le client")}<ul>{client.map(row)}</ul></>}
        {(ready || passports.length > 0) && (!ended || passports.length > 0 || erased) && (
          <>
            {heading("Passeports", !ended && onAsk && trip.travelers.some((t) => passportMissing(t, documents) && !held(t)) && <Button variant="link" onClick={onAsk}>Demander au client</Button>)}
            {erased ? <p className="border-t border-line px-4 py-3 text-sm text-muted-foreground sm:px-5">Copies effacées le {frDay(gone!)}, 6 mois après le retour.</p> : (
              <ul>
                {trip.travelers.map((t) => {
                  const his = passports.filter((d) => d.traveler_id === t.id);
                  return his.length ? his.map(row) : ended ? null : missing(t);
                })}
                {lost.map(row)}
              </ul>
            )}
          </>
        )}
        {internal.length > 0 && <>{heading("Internes, jamais envoyés au client")}<ul>{internal.map(row)}</ul></>}
        {!ended && spare.length > 0 && (
          <>
            {heading("Sur la fiche du client")}
            <ul>
              {spare.map((p) => (
                <li key={p.id} className={cn(ROW, "grid-cols-[2rem_minmax(0,1fr)_auto] sm:pl-[3.125rem]")}>
                  <Thumb ext={p.ext} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="text-[13px] text-muted-foreground">{p.type === "passeport" ? "À qui est-il ?" : `${DOCUMENT_TYPES[p.type].label}, ajouté le ${frDate(p.added_at).slice(0, 5)}`}</p>
                  </div>
                  {p.type === "passeport" ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button variant={p === firstHeld ? "default" : "outline"} disabled={busy} aria-label={`Utiliser « ${p.name} »`} />}>Utiliser</DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-auto min-w-44">
                        {trip.travelers.map((t) => <DropdownMenuItem key={t.id} className="min-h-9 cursor-pointer px-2.5 max-lg:min-h-11 max-lg:text-base" onClick={() => take(p, t.id)}>{travelerLabel(trip, t.id)}</DropdownMenuItem>)}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : <Button variant={p === firstHeld ? "default" : "outline"} disabled={busy} aria-label={`Utiliser « ${p.name} »`} onClick={() => take(p, null)}>Utiliser</Button>}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

        <SelectionBar selection={selection}>
          {kept > 0 && <span role="status" className="px-1 text-[13px] text-muted-foreground max-sm:w-full max-sm:text-center">{sendable.length ? `${kept} ne ${kept > 1 ? "partiront" : "partira"} pas : passeport ou interne.` : "Passeports et internes ne partent pas par email."}</span>}
          {onSend && <Button size="sm" disabled={busy || !sendable.length} onClick={() => { onSend(sendable.map((d) => d.id)); selection.clear(); }}><Send aria-hidden className="max-sm:hidden" />Envoyer</Button>}
          <Button size="sm" variant="outline" disabled={busy} onClick={bulkDownload}><Download aria-hidden className="sm:hidden" /><span className="max-sm:sr-only">Télécharger</span></Button>
          <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={busy || locked} title={locked ? "Seule la direction supprime un document ajouté par quelqu'un d'autre." : undefined} onClick={bulkRemove}><Trash2 aria-hidden className="sm:hidden" /><span className="max-sm:sr-only">Supprimer</span></Button>
        </SelectionBar>

      <input ref={picker} type="file" multiple accept={ACCEPT} hidden aria-label="Ajouter des documents" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) add(files); }} />
      <input ref={passPicker} type="file" accept={ACCEPT} hidden aria-label="Ajouter un passeport" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f && passFor.current) addPassport(passFor.current, f); }} />
      {over && <div aria-hidden className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-foreground/60 p-6"><p className="rounded-xl border-2 border-dashed border-foreground bg-card px-8 py-10 font-display text-xl">Déposez les fichiers pour ce voyage</p></div>}

      <AddDocuments api={api} uploads={uploads} admin={admin} finalFocus={() => title.current ?? true} />
      <DocumentViewer api={api} documents={ordered} id={view} admin={admin} onShow={show} finalFocus={back} onSend={onSend && ((ids) => { show(null); onSend(ids); })} />
    </div>
  );
}
