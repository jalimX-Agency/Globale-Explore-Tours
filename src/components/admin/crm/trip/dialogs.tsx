"use client";

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { Copy, Mail, MessageCircle, Trash2 } from "lucide-react";
import { whatsappNumber, type PaymentMethod, type TripDetail, type TripPayment, type TripTraveler } from "@/lib/crm-types";
import { frDay, today } from "@/lib/quote";
import { askMessage, count, METHODS, money, travelerName } from "@/lib/trip";
import { addTraveler, cancelTrip, deletePayment, removeTraveler, resumeTrip, savePayment, saveTrip, type TripResult } from "@/app/admin/(crm)/crm/dossiers/actions";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { fieldBase } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { Textarea } from "@/components/admin/ui/textarea";
import { cn } from "@/lib/utils";
import { DestinationInput } from "../destination-input";
import { Label } from "../inline-editor";
import { cents, priceText } from "../quote/quote-lines";
import { Problem } from "../quote/quote-parts";
import type { Applied, TripApi, Undo } from "./use-trip";

export type TripDialog =
  | { kind: "pay"; payment?: TripPayment }
  | { kind: "trip" }
  | { kind: "cancel" }
  | { kind: "resume" }
  | { kind: "ask" }
  | { kind: "remove"; traveler: TripTraveler };

const HINT = "text-[13px] text-muted-foreground";
const NOTE = "rounded-lg bg-sunken px-3 py-2.5 text-sm";

/** A field with its label and, once checked, what is wrong with it. */
export function Row({ label, error, children, className }: { label: string; error?: string; children: (props: { "aria-invalid": boolean; "aria-describedby"?: string }) => React.ReactNode; className?: string }) {
  const id = useId();
  return (
    <Label text={label} className={className}>
      {children({ "aria-invalid": !!error, "aria-describedby": error ? id : undefined })}
      {error && <span id={id} role="alert" className="text-[13px] text-destructive">{error}</span>}
    </Label>
  );
}

export function EuroInput(props: React.ComponentProps<typeof Input>) {
  return (
    <span className="relative">
      <Input inputMode="decimal" autoComplete="off" maxLength={14} {...props} className={cn("pr-8 tabular-nums", props.className)} />
      <span aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">€</span>
    </span>
  );
}

export type TripFields = { destination: string; departure_on: string; return_on: string; total: string };

/** The same checks for a trip being changed and for a new one. */
export function checkTrip(v: TripFields): Partial<Record<keyof TripFields, string>> {
  const total = cents(v.total);
  return {
    destination: v.destination.trim() ? undefined : "Indiquez la destination.",
    departure_on: v.departure_on ? undefined : "Choisissez la date de départ.",
    return_on: !v.return_on ? "Choisissez la date de retour." : v.departure_on && v.return_on < v.departure_on ? "Le retour est avant le départ." : undefined,
    total: total === null ? "Ce prix ne se lit pas." : total <= 0 ? "Écrivez le prix total." : undefined,
  };
}

/** Shows what is wrong and goes to the first field to fix. False when everything is fine. */
export function refuse<K extends string>(form: HTMLFormElement | null, errors: Partial<Record<K, string>>, show: (e: Partial<Record<K, string>>) => void): boolean {
  flushSync(() => show(errors));
  if (!Object.values(errors).some(Boolean)) return false;
  form?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  return true;
}

type FormProps = { api: TripApi; onClose: () => void; busy: boolean; submit: (work: () => Promise<TripResult>, done: (res: Extract<Applied, { trip: TripDetail }>) => void) => void; error: string | null };

function Footer({ busy, onClose, label, busyLabel = "Enregistrement…", keep = "Annuler", variant = "accent" }: { busy: boolean; onClose: () => void; label: string; busyLabel?: string; keep?: string; variant?: "accent" | "default" | "destructive" }) {
  return (
    <DialogFooter>
      <Button variant="outline" disabled={busy} onClick={onClose}>{keep}</Button>
      <Button type="submit" variant={variant} disabled={busy}>{busy ? busyLabel : label}</Button>
    </DialogFooter>
  );
}

/** What saving this amount will do to the file, said before saving. */
function effect(t: TripDetail, amount: number | null, previous: number): { text: string; wrong?: boolean } {
  if (amount === null) return { text: "Ce montant ne se lit pas. Exemple : 1 450,50" };
  if (!amount) return { text: "Écrivez le montant reçu." };
  const paid = t.paid_cents - previous + amount;
  if (paid > t.total_cents) return { text: `Attention : le client aura payé ${money(paid - t.total_cents)} de trop.`, wrong: true };
  if (t.status === "termine") return { text: paid === t.total_cents ? "Le voyage sera entièrement payé." : `Il restera ${money(t.total_cents - paid)} à payer.` };
  if (paid < t.deposit_cents) return { text: `Il manquera encore ${money(t.deposit_cents - paid)} pour ${t.balance_due_on ? "l'acompte" : "le total"}. Le dossier reste en attente.` };
  const missing = t.travelers_count - t.travelers_done;
  if (missing) return { text: `Le montant demandé sera atteint. Le dossier sera confirmé quand ${count(missing, "voyageur sera complété", "voyageurs seront complétés")}.` };
  if (paid === t.total_cents) return { text: "Le voyage sera entièrement payé : le dossier sera « Soldé »." };
  return { text: `Le dossier sera « Confirmé ». Il restera ${money(t.total_cents - paid)} à payer${t.balance_due_on ? ` avant le ${frDay(t.balance_due_on)}` : ""}.` };
}

function PayForm({ api, payment, onClose, busy, submit, error }: FormProps & { payment?: TripPayment }) {
  const { trip, say } = api;
  const form = useRef<HTMLFormElement>(null);
  const [editing] = useState(payment); // stays put while the window closes
  const [amount, setAmount] = useState(() => priceText(editing?.amount_cents ?? (trip.paid_cents < trip.deposit_cents ? trip.deposit_cents - trip.paid_cents : Math.max(0, trip.total_cents - trip.paid_cents))));
  const [on, setOn] = useState(editing?.received_on ?? today());
  const [method, setMethod] = useState<PaymentMethod>(editing?.method ?? "virement");
  const [note, setNote] = useState(editing?.note ?? "");
  const [errors, setErrors] = useState<Partial<Record<"amount" | "on", string>>>({});
  const value = cents(amount);
  const says = effect(trip, value, editing?.amount_cents ?? 0);

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = {
      amount: value === null ? "Ce montant ne se lit pas." : value <= 0 ? "Écrivez un montant." : undefined,
      on: !on || on > today() ? "Choisissez une date passée ou aujourd'hui." : undefined,
    };
    if (refuse(form.current, found, setErrors)) return;
    const values = { amount_cents: value!, received_on: on, method, note: note.trim() || null };
    submit(() => savePayment(trip.id, values, editing?.id), (res) => {
      const added = res.trip.payments.find((p) => !res.before.payments.some((b) => b.id === p.id));
      const undo: Undo | undefined = editing ? () => savePayment(trip.id, editing, editing.id) : added && (() => deletePayment(trip.id, added.id));
      say(`${money(values.amount_cents)} enregistrés.`, res, undo);
    });
  }

  return (
    <form ref={form} noValidate onSubmit={send} className="contents">
      <DialogTitle className="pr-10">{editing ? "Corriger le paiement" : "Noter un paiement"}</DialogTitle>
      <div className="grid grid-cols-2 items-start gap-3">
        <Row label="Montant reçu" error={errors.amount}>
          {(a) => <EuroInput {...a} autoFocus onFocus={(e) => e.target.select()} value={amount} onChange={(e) => { setAmount(e.target.value); setErrors((p) => ({ ...p, amount: undefined })); }} />}
        </Row>
        <Row label="Reçu le" error={errors.on}>
          {(a) => <Input {...a} type="date" max={today()} value={on} onChange={(e) => { setOn(e.target.value); setErrors((p) => ({ ...p, on: undefined })); }} />}
        </Row>
      </div>
      <Label text="Moyen">
        <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className={cn(fieldBase, "h-9 max-lg:h-11 max-lg:text-base")}>
          {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </Label>
      <Label text="Note (facultatif)"><Input value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} /></Label>
      <p role="status" className={cn(NOTE, says.wrong && "bg-[var(--color-status-warning-soft)] text-[var(--color-status-warning-text)]")}>{says.text}</p>
      {editing && (
        <Button
          variant="ghost"
          className="justify-self-start text-destructive hover:bg-destructive/10 hover:text-destructive"
          disabled={busy}
          onClick={() => submit(() => deletePayment(trip.id, editing.id), (res) => say("Paiement supprimé.", res, () => savePayment(trip.id, editing)))}
        >
          <Trash2 aria-hidden />
          Supprimer ce paiement
        </Button>
      )}
      <Problem>{error}</Problem>
      <Footer busy={busy} onClose={onClose} label="Enregistrer" />
    </form>
  );
}

function TripForm({ api, onClose, busy, submit, error }: FormProps) {
  const { trip, say } = api;
  const form = useRef<HTMLFormElement>(null);
  const [v, setV] = useState<TripFields>({ destination: trip.destination ?? "", departure_on: trip.departure_on ?? "", return_on: trip.return_on ?? "", total: priceText(trip.total_cents) });
  const [errors, setErrors] = useState<Partial<Record<keyof TripFields, string>>>({});
  const set = (key: keyof TripFields, value: string) => { setV((p) => ({ ...p, [key]: value })); setErrors((p) => ({ ...p, [key]: undefined })); };
  const total = cents(v.total) ?? 0;

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || refuse(form.current, checkTrip(v), setErrors)) return;
    const before = { destination: trip.destination ?? "", departure_on: trip.departure_on ?? "", return_on: trip.return_on ?? "", total_cents: trip.total_cents };
    const values = { destination: v.destination.trim(), departure_on: v.departure_on, return_on: v.return_on, total_cents: total };
    if (JSON.stringify(before) === JSON.stringify(values)) return onClose();
    submit(() => saveTrip(trip.id, values), (res) => say("Voyage modifié.", res, () => saveTrip(trip.id, before)));
  }

  return (
    <form ref={form} noValidate onSubmit={send} className="contents">
      <DialogTitle className="pr-10">Modifier le voyage</DialogTitle>
      <Row label="Voyage" error={errors.destination}>
        {(a) => <DestinationInput {...a} value={v.destination} onValueChange={(d) => set("destination", d)} placeholder="Choisir ou écrire" />}
      </Row>
      <DateRows v={v} errors={errors} set={set} />
      <Row label="Prix total" error={errors.total}>{(a) => <EuroInput {...a} value={v.total} onChange={(e) => set("total", e.target.value)} />}</Row>
      {total > 0 && total < trip.paid_cents && <p role="status" className={NOTE}>Le client a déjà payé {money(trip.paid_cents)} : {money(trip.paid_cents - total)} de trop.</p>}
      <p className={HINT}>{trip.quote ? "Le devis accepté ne change pas. " : ""}L&apos;ancien prix et les anciennes dates restent dans l&apos;historique.</p>
      <Problem>{error}</Problem>
      <Footer busy={busy} onClose={onClose} label="Enregistrer" />
    </form>
  );
}

export function DateRows({ v, errors, set }: { v: Pick<TripFields, "departure_on" | "return_on">; errors: Partial<Record<keyof TripFields, string>>; set: (key: "departure_on" | "return_on", value: string) => void }) {
  return (
    <div className="grid grid-cols-2 items-start gap-3">
      <Row label="Départ" error={errors.departure_on}>{(a) => <Input {...a} type="date" value={v.departure_on} onChange={(e) => set("departure_on", e.target.value)} />}</Row>
      <Row label="Retour" error={errors.return_on}>{(a) => <Input {...a} type="date" min={v.departure_on || undefined} value={v.return_on} onChange={(e) => set("return_on", e.target.value)} />}</Row>
    </div>
  );
}

function CancelForm({ api, onClose, busy, submit, error }: FormProps) {
  const { trip, say } = api;
  const { terms, paid_cents: paid } = trip;
  const form = useRef<HTMLFormElement>(null);
  const owed = (by: "client" | "agence") => (by === "agence" ? paid : Math.max(0, paid - terms.fee_cents));
  const [by, setBy] = useState<"client" | "agence">("client");
  const [reason, setReason] = useState("");
  const [back, setBack] = useState(() => priceText(owed("client")) || "0");
  const [errors, setErrors] = useState<Partial<Record<"reason" | "back", string>>>({});

  const rule = by === "agence"
    ? "Annulation par l'agence : tout ce que le client a payé est remboursé."
    : `${terms.days === null ? "Nos" : `${terms.days < 0 ? "Le départ est passé" : terms.days === 0 ? "Départ aujourd'hui" : `Départ dans ${count(terms.days, "jour")}`} : nos`} conditions prévoient ${terms.percent === null ? `${money(terms.fee_cents)} de frais` : `${terms.percent} % de frais, soit ${money(terms.fee_cents)}`}.`;

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const refund = paid ? cents(back) : 0;
    const found = {
      reason: reason.trim() ? undefined : "Dites pourquoi, en quelques mots.",
      back: refund === null || refund < 0 ? "Ce montant ne se lit pas." : refund > paid ? `Le client a payé ${money(paid)}, pas plus.` : undefined,
    };
    if (refuse(form.current, found, setErrors)) return;
    submit(() => cancelTrip(trip.id, { by, reason: reason.trim(), refund_cents: refund! }), (res) => say("Voyage annulé.", res, () => resumeTrip(trip.id)));
  }

  return (
    <form ref={form} noValidate onSubmit={send} className="contents">
      <DialogTitle className="pr-10">Annuler le voyage</DialogTitle>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium">Qui annule ?</legend>
        <div className="grid grid-cols-2 gap-2">
          {([["client", "Le client"], ["agence", "L'agence"]] as const).map(([value, label]) => (
            <label key={value} className="cursor-pointer">
              <input type="radio" name="by" value={value} checked={by === value} onChange={() => { setBy(value); setBack(priceText(owed(value)) || "0"); setErrors((p) => ({ ...p, back: undefined })); }} className="peer sr-only" />
              <span className="flex min-h-11 items-center justify-center rounded-lg border border-line-strong px-3 text-sm transition-colors peer-checked:border-foreground peer-checked:bg-foreground peer-checked:text-background peer-focus-visible:ring-2 peer-focus-visible:ring-brand-accent peer-focus-visible:ring-offset-2">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Row label="Pourquoi ?" error={errors.reason}>
        {(a) => <Input {...a} autoFocus maxLength={255} value={reason} placeholder="Raison de santé, changement de dates" onChange={(e) => { setReason(e.target.value); setErrors((p) => ({ ...p, reason: undefined })); }} />}
      </Row>
      <p role="status" className={NOTE}>{paid ? rule : "Aucun paiement reçu : rien à rembourser."}</p>
      {paid > 0 && (
        <>
          <Row label="À rembourser au client" error={errors.back}>
            {(a) => <EuroInput {...a} value={back} onChange={(e) => { setBack(e.target.value); setErrors((p) => ({ ...p, back: undefined })); }} />}
          </Row>
          <p className={cn(HINT, "-mt-2")}>Reçu : {money(paid)}. Changez ce montant si un hôtel ou un vol n&apos;est pas remboursé.</p>
        </>
      )}
      <p className={HINT}>Le dossier reste consultable dans « Annulés ». Aucun message n&apos;est envoyé au client.</p>
      <Problem>{error}</Problem>
      <Footer busy={busy} onClose={onClose} label="Annuler le voyage" busyLabel="Annulation…" keep="Garder le voyage" variant="destructive" />
    </form>
  );
}

function ResumeForm({ api, onClose, busy, submit, error }: FormProps) {
  const { trip, say } = api;
  const [cancel] = useState(trip.cancel);
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(() => resumeTrip(trip.id), (res) => say("Le voyage est de nouveau actif.", res, cancel ? () => cancelTrip(trip.id, { by: cancel.by, reason: cancel.reason, refund_cents: cancel.refund_cents }) : undefined)); }} className="contents">
      <DialogTitle className="pr-10">Reprendre ce voyage ?</DialogTitle>
      <DialogDescription>
        Le dossier redevient actif avec ses voyageurs et ses paiements.{cancel && cancel.refund_cents > 0 ? " Le montant à rembourser est retiré." : ""}
      </DialogDescription>
      <Problem>{error}</Problem>
      <Footer busy={busy} onClose={onClose} label="Reprendre" variant="default" />
    </form>
  );
}

function RemoveForm({ api, traveler, onClose, busy, submit, error }: FormProps & { traveler: TripTraveler }) {
  const { trip, say } = api;
  const [name] = useState(() => travelerName(traveler) || `Le voyageur ${trip.travelers.findIndex((t) => t.id === traveler.id) + 1}`);
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(() => removeTraveler(trip.id, traveler.id), (res) => say("Voyageur retiré.", res, () => addTraveler(trip.id, res.trip.restore))); }} className="contents">
      <DialogTitle className="pr-10">Retirer ce voyageur ?</DialogTitle>
      <DialogDescription>{name} ne partira plus. Ses informations sont effacées.</DialogDescription>
      <p className={HINT}>Le prix ne change pas tout seul : corrigez-le dans « Voyage » si besoin.</p>
      <Problem>{error}</Problem>
      <Footer busy={busy} onClose={onClose} label="Retirer" variant="destructive" />
    </form>
  );
}

function AskForm({ trip, signature, onClose }: { trip: TripDetail; signature: string; onClose: () => void }) {
  // Follows the file until someone edits it: a field typed just before may still be saving.
  const [edited, setText] = useState<string | null>(null);
  const text = edited ?? askMessage(trip, signature);
  const { contact } = trip;
  const wa = whatsappNumber(contact.whatsapp) ?? whatsappNumber(contact.phone);
  const link = cn(buttonVariants({ variant: "outline" }), "max-sm:min-h-11");
  return (
    <>
      <DialogTitle className="pr-10">Demander au client</DialogTitle>
      <Label text="Message">
        <Textarea rows={11} value={text} onChange={(e) => setText(e.target.value)} />
      </Label>
      <p className={HINT}>
        La liste contient seulement ce qui manque. Rien ne part sans vous.
        {!wa && contact.phone ? " WhatsApp demande un numéro avec l'indicatif du pays (+33…)." : ""}
      </p>
      <DialogFooter className="sm:justify-start">
        <Button
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              toast.success("Message copié.");
              onClose();
            } catch {
              toast.error("La copie n'a pas marché. Sélectionnez le texte et copiez-le.");
            }
          }}
        >
          <Copy aria-hidden />
          Copier
        </Button>
        {wa && <a href={`https://wa.me/${wa}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={onClose} className={link}><MessageCircle aria-hidden />WhatsApp</a>}
        {contact.email && <a href={`mailto:${contact.email}?subject=${encodeURIComponent(`Votre voyage${trip.destination ? ` : ${trip.destination}` : ""}`)}&body=${encodeURIComponent(text)}`} onClick={onClose} className={cn(link, "bg-primary text-primary-foreground")}><Mail aria-hidden />Email</a>}
      </DialogFooter>
    </>
  );
}

/** Every window of a trip file. `onDone` runs once something was saved, with where to put the focus back. */
export function TripDialogs({ api, dialog, onClose, onDone, signature, finalFocus }: {
  api: TripApi;
  dialog: TripDialog | null;
  onClose: () => void;
  onDone: (kind: TripDialog["kind"]) => void;
  signature: string;
  finalFocus: React.RefObject<HTMLElement | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (busy) return;
    setError(null);
    onClose();
  };

  async function submit(work: () => Promise<TripResult>, done: (res: Extract<Applied, { trip: TripDetail }>) => void) {
    if (busy || !dialog) return;
    setBusy(true);
    setError(null);
    const res = await api.apply(work);
    setBusy(false);
    if (!res.trip) return setError(res.error);
    onDone(dialog.kind);
    onClose();
    done(res);
  }

  const props = { api, onClose: close, busy, submit, error };
  return (
    <Dialog open={dialog !== null} onOpenChange={(o) => !o && close()}>
      <DialogContent finalFocus={finalFocus} className={cn(phoneSheet, TOUCH, "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-lg")}>
        {dialog?.kind === "pay" && <PayForm {...props} payment={dialog.payment} />}
        {dialog?.kind === "trip" && <TripForm {...props} />}
        {dialog?.kind === "cancel" && <CancelForm {...props} />}
        {dialog?.kind === "resume" && <ResumeForm {...props} />}
        {dialog?.kind === "remove" && <RemoveForm {...props} traveler={dialog.traveler} />}
        {dialog?.kind === "ask" && <AskForm trip={api.trip} signature={signature} onClose={close} />}
      </DialogContent>
    </Dialog>
  );
}

