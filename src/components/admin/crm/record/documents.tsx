"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Download, Plus, RotateCw, X } from "lucide-react";
import { frDate, type ClientDocument, type DocumentTrip, type DocumentType } from "@/lib/crm-types";
import { clientPath, DOCUMENT_TYPES, fileHref, holderOf, RECORD_TYPES, recordName, sizeText, tripPath } from "@/lib/documents";
import { count } from "@/lib/trip";
import { addToRecord, changeRecordDocuments, editRecordDocument, type Move, type Saved } from "@/app/admin/(crm)/crm/prospects/document-actions";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";
import { Label } from "../inline-editor";
import { SelectionBar, SelectRow, useSelection } from "../selection";
import { extOf, SELECT, Thumb } from "../trip/add-documents";
import { ACCEPT, Preview } from "../trip/document-viewer";
import { useUploads, type Uploads } from "../trip/use-uploads";
import { FormDialog } from "./form-dialog";
import { useRecord } from "./context";

const FAILED = "Le CRM n'a pas répondu. Réessayez.";
const TYPES = RECORD_TYPES.map((t) => t.value);
const travelerOf = (t: DocumentTrip["travelers"][number], i: number) => [t.first_name, t.last_name].filter(Boolean).join(" ") || `Voyageur ${i + 1}`;
const added = (iso: string) => (new Date(iso).toDateString() === new Date().toDateString() ? "ajouté aujourd'hui" : `ajouté le ${frDate(iso)}`);
const hrefOf = (contact: number, d: ClientDocument) => (d.trip_file_id ? fileHref(d.trip_file_id, d) : `${clientPath(contact)}/documents/${d.id}`);

function fate(d: ClientDocument): string {
  if (!d.kept) return "Sans voyage";
  if (!d.kept.until) return "Gardé pour son voyage";
  const day = frDate(d.kept.until);
  return d.kept.sold ? `Effacé le ${day}, après son voyage` : `Effacé le ${day.slice(0, 5)} si rien n'est vendu`;
}

/** "Claire", "Marc": whose passport it is, once it goes into a trip. */
function Owner({ trip, name, label = "À qui est ce passeport ?", value, missing, onChange }: { trip: DocumentTrip; name: string; label?: string; value: number | null; missing: boolean; onChange: (id: number | null) => void }) {
  return (
    <Label text={label}>
      <select value={value ?? ""} aria-label={`À qui est « ${name} » ?`} aria-invalid={missing} className={SELECT} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="" disabled>Choisir</option>
        {trip.travelers.map((t, i) => <option key={t.id} value={t.id}>{travelerOf(t, i)}</option>)}
      </select>
      {missing && <span role="alert" className="text-[13px] text-destructive">Choisissez une personne.</span>}
    </Label>
  );
}

function TripSelect({ trips, value, none, passport, missing, onChange }: { trips: DocumentTrip[]; value: number | null; /** What no trip is called. */ none?: string; passport: boolean; missing?: boolean; onChange: (id: number | null) => void }) {
  return (
    <Label text="Voyage">
      <select value={value ?? ""} aria-invalid={missing} className={SELECT} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="" disabled={!none}>{none ?? "Choisir"}</option>
        {trips.map((t) => <option key={t.id} value={t.id} disabled={passport && !t.passports && t.id !== value}>{t.name}{passport && !t.passports ? " (rentré depuis plus de 6 mois)" : ""}</option>)}
      </select>
      {missing && <span role="alert" className="text-[13px] text-destructive">Choisissez un voyage.</span>}
    </Label>
  );
}

/** What the client sent before anything was sold, then the papers of their trips. */
export function RecordDocuments({ documents, waitingQuote }: { documents: ClientDocument[]; /** A trip quoted and not accepted yet. */ waitingQuote: string | null }) {
  const { c } = useRecord();
  const trips = c.document_trips ?? [];
  const uploads = useUploads({ path: clientPath(c.id), travelers: [], types: TYPES });
  const title = useRef<HTMLHeadingElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [asked, setAsked] = useState<{ kind: "see"; id: number } | { kind: "move" } | null>(null);
  const [round, setRound] = useState(0);
  const [pending, run] = useTransition();
  const loose = documents.filter((d) => d.trip_file_id === null);
  const groups = (c.trip_files ?? []).map((t) => ({ id: t.id, name: t.destination ?? t.reference, list: documents.filter((d) => d.trip_file_id === t.id) })).filter((g) => g.list.length);
  const selection = useSelection([...loose, ...groups.flatMap((g) => g.list)]);
  const seen = asked?.kind === "see" ? documents.find((d) => d.id === asked.id) : undefined;
  const locked = selection.chosen.some((d) => !d.can_delete);
  const back = () => (opener.current?.isConnected ? opener.current : title.current ?? true);
  const ready = c.documents_ready !== false;

  function open(next: typeof asked) {
    opener.current = document.activeElement as HTMLElement | null;
    setAsked(next);
  }

  function say(message: string, undo: () => Promise<Saved>) {
    toast.success(message, {
      id: "record-documents", duration: 8000,
      action: { label: "Annuler", onClick: () => void undo().then((r) => { if (!r.ok) toast.error(r.error ?? FAILED); }, () => toast.error(FAILED)) },
    });
  }

  function remove() {
    const { ids, chosen } = selection;
    run(async () => {
      try {
        const res = await changeRecordDocuments(c.id, { delete: ids });
        if (!res.ok) return void toast.error(res.error);
        selection.clear();
        title.current?.focus({ preventScroll: true });
        say(ids.length > 1 ? `${ids.length} documents supprimés.` : `« ${chosen[0].name} » supprimé.`, () => changeRecordDocuments(c.id, { restore: ids }));
      } catch (e) {
        unstable_rethrow(e);
        toast.error(FAILED);
      }
    });
  }

  const row = (d: ClientDocument) => (
    <li key={d.id} className={cn("relative grid min-h-14 grid-cols-[1.125rem_2rem_minmax(0,1fr)] items-center gap-x-3 border-t border-line px-4 py-2 has-[button:hover]:bg-background sm:grid-cols-[1.125rem_2rem_minmax(0,1fr)_auto] sm:px-5", selection.has(d.id) && "bg-sunken")}>
      <SelectRow selection={selection} id={d.id} name={d.name} className="max-sm:row-span-2" />
      <Thumb ext={d.ext} className="max-sm:row-span-2" />
      <div className="min-w-0">
        <button type="button" onClick={() => open({ kind: "see", id: d.id })} className="block max-w-full cursor-pointer truncate rounded-sm text-left text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-brand-accent focus-visible:after:ring-inset">{d.name}</button>
        <p className="truncate text-[13px] text-muted-foreground tabular-nums">{DOCUMENT_TYPES[d.type].label}, {added(d.added_at)}</p>
      </div>
      {d.trip_file_id === null && <span className="text-[13px] text-muted-foreground tabular-nums max-sm:col-start-3 sm:text-right">{fate(d)}</span>}
    </li>
  );

  return (
    <div className="flex flex-col gap-3 pt-3">
      <section aria-labelledby="titre-documents" className="overflow-clip rounded-xl border border-line bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
          <div>
            <h2 id="titre-documents" ref={title} tabIndex={-1} className="font-display text-[17px] leading-tight font-medium outline-none">Documents</h2>
            {documents.length > 0 && <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">{count(documents.length, "document")}</p>}
          </div>
          {ready && !c.archived && <Button variant="outline" className="max-lg:h-11" aria-label="Ajouter un document" onClick={() => picker.current?.click()}><Plus aria-hidden />Ajouter</Button>}
        </div>
        {!ready && <p className="border-t border-line px-4 py-3.5 text-sm text-muted-foreground sm:px-5">Le stockage privé des documents n&apos;est pas encore branché. L&apos;ajout sera possible dès qu&apos;il le sera.</p>}
        {ready && !documents.length && <p className="border-t border-line px-4 py-3.5 text-sm text-muted-foreground sm:px-5">Un passeport, un contrat ou un programme reçu avant que le voyage soit vendu.</p>}
        {loose.length > 0 && <ul>{loose.map(row)}</ul>}
        {groups.map((g) => (
          <div key={g.id}>
            <div className="flex min-h-11 items-center justify-between gap-3 border-t border-line bg-background px-4 sm:px-5">
              <h3 className="eyebrow min-w-0 truncate">{g.name}</h3>
              <Link href={tripPath(g.id)} aria-label={`Ouvrir le dossier ${g.name}`} className="inline-flex shrink-0 items-center rounded-sm text-[13px] font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11">Ouvrir le dossier</Link>
            </div>
            <ul>{g.list.map(row)}</ul>
          </div>
        ))}
      </section>

      {/* On a phone, above the page's own bar. */}
      <SelectionBar selection={selection} className="max-lg:bottom-[calc(env(safe-area-inset-bottom)+5.25rem)]">
        {trips.length > 0 && <Button size="sm" variant="outline" disabled={pending} onClick={() => open({ kind: "move" })}>Ranger<span className="max-sm:sr-only"> dans un voyage</span></Button>}
        {locked ? <span role="status" className="px-1 text-[13px] leading-tight text-muted-foreground max-sm:max-w-32">Seule la direction peut supprimer.</span>
          : <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={pending} onClick={remove}>Supprimer</Button>}
      </SelectionBar>

      <input ref={picker} type="file" multiple accept={ACCEPT} hidden aria-label="Ajouter des documents" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) { toast.dismiss("record-documents"); setRound((n) => n + 1); uploads.add(files); } }} />
      <AddToRecord key={`add-${round}`} uploads={uploads} contactId={c.id} client={c.first_name || c.last_name} trips={trips} waitingQuote={waitingQuote} finalFocus={() => title.current ?? true}
        onSaved={(n, ids) => say(n > 1 ? `${n} documents ajoutés.` : "Document ajouté.", () => changeRecordDocuments(c.id, { delete: ids }))} />
      {seen && <See key={`see-${seen.id}`} d={seen} contactId={c.id} trips={trips} finalFocus={back} onClose={() => setAsked(null)} />}
      {asked?.kind === "move" && <MoveDialog chosen={selection.chosen} contactId={c.id} trips={trips} finalFocus={back} onClose={() => setAsked(null)}
        onSaved={(name, undo) => { setAsked(null); selection.clear(); opener.current = title.current; say(`Rangé dans ${name}.`, () => changeRecordDocuments(c.id, { move: undo })); }} />}
    </div>
  );
}

function AddToRecord({ uploads, contactId, client, trips, waitingQuote, finalFocus, onSaved }: {
  uploads: Uploads; contactId: number; client: string; trips: DocumentTrip[]; waitingQuote: string | null; finalFocus: () => HTMLElement | true; onSaved: (n: number, ids: number[]) => void;
}) {
  const { entries } = uploads;
  const [names, setNames] = useState<Record<string, string>>({});
  const [owners, setOwners] = useState<Record<string, number | null>>({});
  const [trip, setTrip] = useState<DocumentTrip | null>(null);
  const [checked, setChecked] = useState(false);
  const good = entries.filter((e) => !e.error);
  const passport = good.some((e) => e.type === "passeport");
  const nameOf = (e: (typeof entries)[number]) => names[e.uid] ?? (e.type ? recordName(e.file.name, e.type, client) : e.file.name.replace(/\.\w{2,5}$/, ""));
  const ownerOf = (e: (typeof entries)[number]) => (trip && e.type === "passeport" ? (owners[e.uid] ?? holderOf(nameOf(e), trip.travelers)) : null);
  const incomplete = () => good.some((e) => !e.type || !nameOf(e).trim() || (trip && e.type === "passeport" && !ownerOf(e))) || (passport && !!trip && !trip.passports);

  return (
    <FormDialog
      open={entries.length > 0} onClose={uploads.clear} finalFocus={finalFocus}
      title={entries.length > 1 ? `Ajouter ${entries.length} documents` : "Ajouter un document"}
      submit="Ajouter" busy={good.some((e) => e.progress < 1) ? "Envoi…" : "Enregistrement…"} dirty={good.length > 0}
      check={() => { setChecked(true); return !incomplete(); }}
      save={async () => {
        if (!good.length) return { error: "Aucun fichier à ajouter." };
        await uploads.settled();
        const sent = uploads.now();
        if (sent.some((e) => e.error && good.some((g) => g.uid === e.uid))) return { error: "Un fichier n'est pas arrivé. Réessayez-le, ou retirez-le." };
        const res = await addToRecord(contactId, sent.filter((e) => !e.error).map((e) => ({ uid: e.uid, size: e.file.size, name: nameOf(e).trim(), type: e.type as DocumentType, traveler_id: ownerOf(e) })), trip?.id ?? null);
        return res;
      }}
      onSaved={(res) => { uploads.clear(); onSaved(good.length, (res as Saved).ids ?? []); }}
    >
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-5">
        {entries.map((e) => (
          <li key={e.uid} className="grid grid-cols-[minmax(0,1fr)] gap-3 not-first:border-t not-first:border-line not-first:pt-5">
            <div className="flex items-center gap-3 rounded-lg bg-sunken p-2.5 max-sm:flex-wrap">
              <Thumb ext={extOf(e.file)} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={e.file.name}>{e.file.name}</p>
                {e.error ? <p role="alert" className="text-[13px] text-destructive">{e.error}</p>
                  : <p className="text-[13px] text-muted-foreground tabular-nums">{e.progress < 1 ? `Envoi, ${Math.round(e.progress * 100)}\u00a0%` : `Arrivé, ${sizeText(e.file.size)}`}</p>}
              </div>
              {e.retry && <Button type="button" variant="outline" className="max-sm:order-last max-sm:h-11 max-sm:w-full" onClick={() => uploads.retry(e.uid)}><RotateCw aria-hidden />Réessayer</Button>}
              <Button type="button" size="icon" variant="ghost" className="max-lg:size-11" aria-label={`Retirer ${e.file.name}`} onClick={() => uploads.remove(e.uid)}><X aria-hidden /></Button>
            </div>
            {!e.error && (
              <>
                <Label text="Type">
                  <select value={e.type} aria-invalid={checked && !e.type} className={SELECT} onChange={(ev) => uploads.set(e.uid, { type: ev.target.value as DocumentType })}>
                    <option value="" disabled>Choisir</option>
                    {RECORD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                  {checked && !e.type && <span role="alert" className="text-[13px] text-destructive">Choisissez un type.</span>}
                </Label>
                <Label text="Nom">
                  <Input value={nameOf(e)} maxLength={150} aria-invalid={checked && !nameOf(e).trim()} onChange={(ev) => setNames((all) => ({ ...all, [e.uid]: ev.target.value }))} />
                  {checked && !nameOf(e).trim() ? <span role="alert" className="text-[13px] text-destructive">Donnez un nom au document.</span>
                    : e.type === "passeport" && <span className="text-[13px] text-muted-foreground">Changez le nom si c&apos;est le passeport d&apos;une autre personne.</span>}
                </Label>
              </>
            )}
          </li>
        ))}
      </ul>
      {trips.length > 0 && (
        <div className="grid gap-1">
          <TripSelect trips={trips} value={trip?.id ?? null} none="Aucun" passport={passport} onChange={(id) => setTrip(trips.find((t) => t.id === id) ?? null)} />
          {passport && trip && !trip.passports && <p role="alert" className="text-[13px] text-destructive">Ce voyage est rentré depuis plus de 6 mois : un passeport n&apos;y est plus gardé.</p>}
        </div>
      )}
      {trip?.passports && good.filter((e) => e.type === "passeport").map((e, _, all) => <Owner key={e.uid} trip={trip} name={nameOf(e)} label={all.length > 1 ? `À qui est « ${nameOf(e)} » ?` : undefined} value={ownerOf(e)} missing={checked && !ownerOf(e)} onChange={(id) => setOwners((old) => ({ ...old, [e.uid]: id }))} />)}
      {!trip && (
        <p className={cn("text-[13px] text-muted-foreground", trips.length > 0 && "-mt-2")}>
          {waitingQuote && `Le devis « ${waitingQuote} » n'est pas encore accepté${trips.length ? " : laissez « Aucun »" : ""}. `}
          {waitingQuote || !trips.length ? `Le dossier vous proposera ${good.length > 1 ? "ces documents" : "ce document"} quand le voyage sera vendu.` : `Vous pourrez ${good.length > 1 ? "les" : "le"} ranger dans un voyage plus tard.`}
        </p>
      )}
    </FormDialog>
  );
}

/** The document, and what can be said about it. */
function See({ d, contactId, trips, finalFocus, onClose }: { d: ClientDocument; contactId: number; trips: DocumentTrip[]; finalFocus: () => HTMLElement | true; onClose: () => void }) {
  const [name, setName] = useState(d.name);
  const [type, setType] = useState(d.type);
  const [to, setTo] = useState(d.trip_file_id);
  const [owner, setOwner] = useState(d.traveler_id);
  const [checked, setChecked] = useState(false);
  const trip = trips.find((t) => t.id === to);
  const passport = type === "passeport";
  const asks = passport && !!trip && to !== d.trip_file_id;
  const src = hrefOf(contactId, d);
  // A cancelled trip is no longer offered, but the document is still in it.
  const settled = d.trip_file_id !== null && !trips.some((t) => t.id === d.trip_file_id);

  return (
    <FormDialog
      open wide onClose={onClose} finalFocus={finalFocus} title={d.name} submit="Enregistrer"
      dirty={name !== d.name || type !== d.type || to !== d.trip_file_id}
      check={() => { setChecked(true); return !!name.trim() && !(asks && !owner); }}
      save={async () => editRecordDocument(contactId, d.id, { name: name.trim(), ...(d.trip_file_id === null ? { type } : {}), trip_file_id: to, traveler_id: passport ? owner : null })}
      onSaved={() => { toast.success(to !== d.trip_file_id ? (trip ? `Rangé dans ${trip.name}.` : "Remis sur la fiche.") : "Document enregistré."); onClose(); }}
    >
      <div className="relative h-[38dvh] min-h-52 overflow-hidden rounded-lg bg-sunken sm:h-[46dvh]"><Preview src={src} d={d} /></div>
      <div className="-mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-56 text-[13px] text-muted-foreground tabular-nums">
          {d.ext.toUpperCase()}, {sizeText(d.size)}, {added(d.added_at)}{d.added_by ? ` par ${d.added_by}` : ""}.{d.type === "passeport" && " Chaque ouverture est notée au journal."}{d.kept && ` ${fate(d)}.`}
        </p>
        <a href={`${src}?telecharger`} download className={cn(buttonVariants({ variant: "outline" }), "max-lg:min-h-11")}><Download aria-hidden />Télécharger</a>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Label text="Nom">
          <Input value={name} maxLength={150} aria-invalid={checked && !name.trim()} onChange={(e) => setName(e.target.value)} />
          {checked && !name.trim() && <span role="alert" className="text-[13px] text-destructive">Donnez un nom au document.</span>}
        </Label>
        {d.trip_file_id === null && (
          <Label text="Type">
            <select value={type} className={SELECT} onChange={(e) => setType(e.target.value as DocumentType)}>
              {RECORD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </Label>
        )}
        {trips.length > 0 && !settled && <TripSelect trips={trips} value={to} none="Aucun" passport={passport} onChange={(id) => { setTo(id); setOwner(id === d.trip_file_id ? d.traveler_id : holderOf(name, trips.find((t) => t.id === id)?.travelers ?? [])); }} />}
        {asks && <Owner trip={trip} name={name} value={owner} missing={checked && !owner} onChange={setOwner} />}
      </div>
    </FormDialog>
  );
}

function MoveDialog({ chosen, contactId, trips, finalFocus, onClose, onSaved }: { chosen: ClientDocument[]; contactId: number; trips: DocumentTrip[]; finalFocus: () => HTMLElement | true; onClose: () => void; onSaved: (trip: string, undo: Move[]) => void }) {
  const [list] = useState(chosen); // the text stays put while the window closes
  const passports = list.filter((d) => d.type === "passeport");
  const open = trips.filter((t) => t.passports || !passports.length);
  const [to, setTo] = useState<number | null>(open.length === 1 ? open[0].id : null);
  const [owners, setOwners] = useState<Record<number, number | null>>({});
  const [checked, setChecked] = useState(false);
  const trip = trips.find((t) => t.id === to);
  const ownerOf = (d: ClientDocument) => (trip && d.type === "passeport" ? (d.trip_file_id === trip.id ? d.traveler_id : (owners[d.id] ?? holderOf(d.name, trip.travelers))) : null);

  return (
    <FormDialog
      open onClose={onClose} finalFocus={finalFocus} title={`Ranger ${count(list.length, "document")} dans un voyage`} submit="Ranger" dirty={false}
      check={() => { setChecked(true); return !!trip && passports.every(ownerOf); }}
      save={async () => changeRecordDocuments(contactId, { move: list.map((d) => ({ id: d.id, trip_file_id: trip!.id, traveler_id: ownerOf(d) })) })}
      onSaved={() => onSaved(trip!.name, list.map((d) => ({ id: d.id, trip_file_id: d.trip_file_id, traveler_id: d.traveler_id })))}
    >
      <TripSelect trips={trips} value={to} passport={passports.length > 0} missing={checked && !trip} onChange={(id) => { setTo(id); setOwners({}); }} />
      {trip && passports.filter((d) => d.trip_file_id !== trip.id).map((d) => <Owner key={d.id} trip={trip} name={d.name} label={`À qui est « ${d.name} » ?`} value={ownerOf(d)} missing={checked && !ownerOf(d)} onChange={(id) => setOwners((all) => ({ ...all, [d.id]: id }))} />)}
    </FormDialog>
  );
}
