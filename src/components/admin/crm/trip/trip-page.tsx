"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Mail, Pencil, Plus, Send } from "lucide-react";
import type { TripDetail, TripPayment, TripStatus } from "@/lib/crm-types";
import { groupOf } from "@/lib/documents";
import { frDay } from "@/lib/quote";
import { count, daysTo, methodLabel, money, stepMessage, todoText, TRIP_STATUS, tripDates, type TodoAction } from "@/lib/trip";
import { markRefund } from "@/app/admin/(crm)/crm/dossiers/actions";
import { HelpButton } from "@/components/admin/help/help";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { TOUCH } from "@/components/admin/editor/touch";
import { ListLink } from "@/components/admin/list-link";
import { Reach } from "@/components/admin/ds/reach";
import { Button } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";
import { DraftNote, useComposer } from "../compose/compose";
import { useSelection } from "../selection";
import { Timeline } from "../timeline";
import { DeleteVoyage } from "./delete-voyage";
import { TripDialogs, type TripDialog } from "./dialogs";
import { Documents } from "./documents";
import { TripPartners } from "./trip-partners";
import { Travelers } from "./travelers";
import { TripChip } from "./trip-block";
import { useTrip } from "./use-trip";

const CARD = "overflow-clip rounded-xl border border-line bg-card";
const TITLE = "font-display text-[17px] leading-tight font-medium";
const TEXT_LINK = "underline underline-offset-4 hover:text-brand-accent-dark";
const PATH: TripStatus[] = ["en_attente", "confirme", "solde", "termine"];

function Track({ status }: { status: TripStatus }) {
  const at = PATH.indexOf(status);
  return (
    <ol className="mt-4 grid grid-cols-4 gap-1.5" aria-label="Avancement du dossier">
      {PATH.map((s, i) => (
        <li key={s} aria-current={i === at ? "step" : undefined}>
          <span aria-hidden className={cn("block h-1.5 rounded-full", i > at ? "bg-sunken" : status === "termine" ? "bg-money" : "bg-foreground")} />
          <span className={cn("mt-1.5 block text-[11px] leading-tight", i === at ? "font-semibold" : "text-muted-foreground")}>{TRIP_STATUS[s].label}</span>
        </li>
      ))}
    </ol>
  );
}

/** Where the trip stands on the calendar, after its dates. */
function when(t: TripDetail): string {
  if (t.status === "annule" || t.status === "termine" || !t.departure_on || daysTo(t.return_on ?? t.departure_on) < 0) return count(t.travelers_count, "voyageur");
  const days = daysTo(t.departure_on);
  return days > 0 ? `départ dans ${count(days, "jour")}` : days === 0 ? "départ aujourd'hui" : "en voyage";
}

function Payments({ trip, onPay, onUndoRefund }: { trip: TripDetail; onPay: (p?: TripPayment) => void; onUndoRefund: () => void }) {
  const { cancel } = trip;
  const over = trip.paid_cents - trip.total_cents;
  const last = cancel
    ? { label: "À rembourser", cents: cancel.refunded_on ? 0 : cancel.refund_cents }
    : trip.payment_unknown ? { label: "Reste", cents: null }
    : over > 0 ? { label: "Trop-perçu", cents: over } : { label: "Reste", cents: trip.total_cents - trip.paid_cents };
  const row = "grid min-h-12 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 border-t border-line px-4 py-2 text-sm sm:grid-cols-[5.75rem_minmax(0,1fr)_auto_auto] sm:px-5";
  return (
    <section aria-labelledby="paiements" className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
        <h2 id="paiements" className={TITLE}>Paiements</h2>
        {!cancel && (trip.can_pay ? <Button variant="outline" onClick={() => onPay()}><Plus aria-hidden />Noter un paiement</Button> : <p className="text-[13px] text-muted-foreground">Notés par l&apos;agence</p>)}
      </div>
      <div aria-hidden className="h-1.5 bg-sunken"><div className="h-full bg-money" style={{ width: `${trip.total_cents ? Math.min(100, (trip.paid_cents / trip.total_cents) * 100) : 0}%` }} /></div>
      <dl className="grid grid-cols-3 divide-x divide-line border-t border-line">
        {[{ label: "Prix", cents: trip.total_cents }, { label: "Reçu", cents: trip.payment_unknown ? null : trip.paid_cents }, last].map((m) => (
          <div key={m.label} className="min-w-0 px-3 py-3 sm:px-5">
            <dt className="text-[13px] text-muted-foreground">{m.label}</dt>
            <dd className="text-base font-semibold tabular-nums sm:text-[19px]">{m.cents === null ? "Inconnu" : money(m.cents)}</dd>
          </div>
        ))}
      </dl>
      <ul>
        {trip.payments.map((p) => (
          <li key={p.id} className={row}>
            <span className="text-muted-foreground tabular-nums max-sm:col-start-1 max-sm:row-start-2 max-sm:text-[13px]">{frDay(p.received_on)}</span>
            <span className="min-w-0 break-words max-sm:col-start-1 max-sm:row-start-1">{methodLabel(p.method)}{p.note && <span className="text-muted-foreground"> · {p.note}</span>}</span>
            <span className="font-semibold tabular-nums max-sm:row-span-2">{money(p.amount_cents)}</span>
            {cancel || !trip.can_pay ? <span /> : <Button variant="link" className="max-sm:row-span-2" aria-label={`Corriger le paiement de ${money(p.amount_cents)}`} onClick={() => onPay(p)}>Corriger</Button>}
          </li>
        ))}
        {cancel?.refunded_on && cancel.refund_cents > 0 && (
          <li className={row}>
            <span className="text-muted-foreground tabular-nums max-sm:col-start-1 max-sm:row-start-2 max-sm:text-[13px]">{frDay(cancel.refunded_on)}</span>
            <span className="max-sm:col-start-1 max-sm:row-start-1">Remboursement</span>
            <span className="font-semibold tabular-nums max-sm:row-span-2">−{money(cancel.refund_cents)}</span>
            <Button variant="link" className="max-sm:row-span-2" aria-label="Le remboursement n'est pas encore fait" onClick={onUndoRefund}>Pas encore fait</Button>
          </li>
        )}
        {trip.payments.length === 0 && (
          <li className="border-t border-line px-4 py-3.5 text-sm text-muted-foreground sm:px-5">
            {trip.payment_unknown ? "Le fichier importé ne dit pas ce qui a été payé." : "Aucun paiement noté."}{cancel || trip.payment_unknown ? "" : trip.balance_due_on ? ` Acompte de 33 % : ${money(trip.deposit_cents)}, puis solde avant le ${frDay(trip.balance_due_on)}.` : " Le total est à régler maintenant."}
          </li>
        )}
      </ul>
    </section>
  );
}

/** A sold trip: who leaves, what is paid, and the one thing to do next. */
export function TripPage({ initial, admin }: { initial: TripDetail; admin: boolean }) {
  const api = useTrip(initial);
  const { trip, apply, say } = api;
  const [open, setOpen] = useState<number | null>(null);
  // Sent here to note a payment: its window is already open.
  const path = usePathname();
  const paying = useSearchParams().has("paiement") && todoText(initial).action?.key === "pay";
  const [dialog, setDialog] = useState<TripDialog | null>(paying ? { kind: "pay" } : null);

  function closeDialog() {
    setDialog(null);
    if (paying) window.history.replaceState(null, "", path);
  }
  const [refunding, setRefunding] = useState(false);
  const [erasing, setErasing] = useState(false);
  const eraser = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const next = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [filled, setFilled] = useState(0);
  const selection = useSelection(trip.documents ?? []);
  const focusBack = useRef<HTMLElement | null>(null);

  const { contact: c, cancel } = trip;
  const { api: compose, element: composer } = useComposer({
    contactId: c.id,
    name: c.name,
    about: useMemo(() => ({ trip_file_id: trip.id }), [trip.id]),
    enabled: !!trip.can_write,
    onTrip: (t) => apply(async () => ({ trip: t })),
  });
  const step = todoText(trip);
  const message = stepMessage(trip);
  const quiet = trip.todo.tone === "quiet";
  const over = trip.status === "termine";

  function show(d: TripDialog) {
    focusBack.current = document.activeElement as HTMLElement | null;
    setDialog(d);
  }

  /** After a payment or a cancellation, what comes next is at the top of the page. */
  function saved(kind: TripDialog["kind"]) {
    if (kind === "remove") setOpen(null);
    if (kind === "cancel") setOpen(null);
    if (kind === "pay" || kind === "cancel" || kind === "resume") {
      focusBack.current = next.current;
      window.scrollTo({ top: 0 });
    } else if (kind === "remove") {
      const title = document.getElementById("voyageurs");
      focusBack.current = title;
      // The form that just folded was tall: without this the page stays far below the list.
      requestAnimationFrame(() => title?.scrollIntoView({ block: "center" }));
    }
  }

  async function refund(done: boolean) {
    setRefunding(true);
    const res = await apply(() => markRefund(trip.id, done));
    setRefunding(false);
    if (!res.trip) return void toast.error(res.error);
    say(done ? "Remboursement noté." : "Remboursement remis à faire.", res, () => markRefund(trip.id, !done));
    next.current?.focus({ preventScroll: true });
  }

  const act: Record<TodoAction, () => void> = {
    pay: () => show({ kind: "pay" }),
    fill: () => setOpen(trip.travelers.find((t) => !t.complete)?.id ?? null),
    passport: () => setOpen(trip.todo.traveler_id ?? null),
    refund: () => refund(true),
    add_documents: () => picker.current?.click(),
    send_documents: () => compose.write(undefined, "documents", (trip.documents ?? []).filter((d) => groupOf(d) === "client" && !d.sent_at).map((d) => d.id)),
  };
  const button = (className?: string) => step.action && (
    <Button variant={quiet || message ? "outline" : "accent"} disabled={refunding} className={className} onClick={act[step.action.key]}>{step.action.label}</Button>
  );
  const write = (className?: string) => message && (
    <Button variant={message.waiting ? "outline" : "accent"} className={className} onClick={() => compose.write(undefined, message.template)}><Send aria-hidden />{message.label}</Button>
  );
  // One button within reach of the thumb: the message, or once it is sent, the payment it asked for.
  const writeFirst = message && !(message.waiting && step.action);

  const facts: [string, React.ReactNode][] = [
    ["Départ", trip.departure_on ? frDay(trip.departure_on) : "À préciser"],
    ["Retour", trip.return_on ? frDay(trip.return_on) : "À préciser"],
    ["Solde avant le", trip.balance_due_on ? frDay(trip.balance_due_on) : "dès maintenant"],
    ["Suivi par", trip.owner?.name ?? "Personne"],
    ["Devis", trip.quote ? <Link href={`/admin/crm/devis/${trip.quote.id}`} className={cn(TEXT_LINK, "inline-flex items-center max-lg:min-h-11")}>{trip.quote.reference}</Link> : "Aucun"],
  ];

  return (
    <div className={cn(TOUCH, "max-lg:flex max-lg:min-h-[calc(100dvh-6rem)] max-lg:flex-col")}>
      <div className="max-lg:hidden">
        <AdminBreadcrumb items={[{ label: "CRM", href: "/admin/crm" }, { label: "Dossiers de voyage", href: "/admin/crm/dossiers" }, { label: c.name }]} />
      </div>
      <ListLink href="/admin/crm/dossiers" className="-mt-3 inline-flex min-h-11 items-center gap-2 self-start text-sm text-muted-foreground hover:text-foreground lg:hidden">
        <ArrowLeft aria-hidden className="size-4" />
        Dossiers de voyage
      </ListLink>

      <div className="grid items-start gap-4 max-lg:flex-1 lg:mt-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <section className={CARD}>
            <div className="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                <div className="min-w-0">
                  <div className="flex items-start gap-2.5">
                  <h1 className="min-w-0 font-display text-[23px] leading-tight font-medium break-words sm:text-[26px]">{trip.destination ?? "Voyage"}</h1>
                  <HelpButton className="mt-0.5" />
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground tabular-nums">{tripDates(trip)} · {when(trip)} · <span className="whitespace-nowrap">{trip.reference}</span></p>
                </div>
                <TripChip status={trip.status} />
              </div>
              {cancel ? <p className="mt-3 text-sm">Annulé par {cancel.by === "agence" ? "l'agence" : "le client"}{cancel.on ? ` le ${frDay(cancel.on)}` : ""} : {cancel.reason}</p> : <Track status={trip.status} />}
            </div>
            <div ref={next} tabIndex={-1} role="group" aria-label="Prochaine étape" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-line p-4 outline-none sm:px-5">
              <div className="min-w-0 flex-1 basis-72" aria-live="polite">
                <p className="eyebrow">Prochaine étape</p>
                <p className={cn("mt-1 text-[17px] leading-snug font-semibold", trip.todo.tone === "late" && "text-destructive")}>{message?.title ?? step.title}</p>
                {(message?.title ? message.detail : step.detail) && <p className="mt-0.5 text-sm text-muted-foreground">{message?.title ? message.detail : step.detail}</p>}
                {message?.waiting && <p className="mt-0.5 text-sm text-muted-foreground">{message.detail}</p>}
              </div>
              <div className="flex flex-wrap gap-2 max-lg:w-full max-lg:[&>*]:flex-1">
                {write(writeFirst ? "max-lg:hidden" : "")}
                {button(writeFirst ? "" : "max-lg:hidden")}
              </div>
            </div>
          </section>

          <Travelers api={api} version={filled} open={open} onOpen={setOpen} onAsk={trip.can_write ? () => compose.write(undefined, "voyageurs") : undefined} onRemove={(traveler) => show({ kind: "remove", traveler })} />
          <Payments trip={trip} onPay={(payment) => show({ kind: "pay", payment })} onUndoRefund={() => refund(false)} />
          {trip.documents && (
            <Documents api={api} admin={admin} selection={selection} picker={picker} onViewed={() => setFilled((n) => n + 1)}
              onAsk={trip.can_write ? () => compose.write(undefined, "voyageurs") : undefined}
              onSend={trip.can_write ? (ids) => compose.write(undefined, "documents", ids) : undefined} />
          )}
        </div>

        <div className="min-w-0 space-y-4">
          <section className={cn(CARD, "p-4 sm:p-5")}>
            <h2 className={TITLE}>{c.name}</h2>
            <p className="mt-1 text-sm break-words text-muted-foreground tabular-nums">{c.phone}{c.phone && c.email && <br />}{c.email}</p>
            <Reach labels className="mt-3 [&>*]:flex-auto [&>*]:px-2" name={c.name} phone={c.phone} whatsapp={c.whatsapp} email={c.email}
              write={trip.can_write && <Button variant="outline" onClick={() => compose.write(undefined, "libre")}><Mail aria-hidden />Écrire</Button>} />
            <DraftNote api={compose} className="mt-3" />
            <Link href={`/admin/crm/prospects/${c.id}`} className={cn(TEXT_LINK, "mt-2 inline-flex min-h-9 items-center text-sm max-lg:min-h-11")}>Voir la fiche client</Link>
          </section>

          <section className={cn(CARD, "p-4 sm:p-5")}>
            <div className="flex items-center justify-between gap-3">
              <h2 className={TITLE}>Voyage</h2>
              {!cancel && <Button variant="ghost" size="sm" aria-label="Modifier le voyage" onClick={() => show({ kind: "trip" })}><Pencil aria-hidden />Modifier</Button>}
            </div>
            <dl className="mt-1.5 divide-y divide-line text-sm">
              {facts.filter(([label]) => !(label === "Solde avant le" && (cancel || over))).map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3 py-1.5">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-right font-medium tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <TripPartners api={api} admin={admin} />

          <section className={cn(CARD, "p-4 sm:p-5")}>
            <h2 className={cn(TITLE, "mb-3")}>Historique</h2>
            <Timeline entries={trip.history} />
          </section>

          {over && <p className="text-[13px] text-muted-foreground">Les numéros et les copies de passeport s&apos;effacent 6 mois après le retour.</p>}
          {cancel && !(cancel.refunded_on && cancel.refund_cents > 0) && <Button variant="ghost" onClick={() => show({ kind: "resume" })}>Reprendre ce voyage</Button>}
          {!cancel && !over && (
            <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => show({ kind: "cancel" })}>Annuler le voyage</Button>
          )}
          {admin && !c.anonymized && <Button ref={eraser} variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setErasing(true)}>Supprimer le voyage</Button>}
        </div>
      </div>

      {/* A traveler's form has its own way forward: two buttons at the bottom would compete. */}
      {(step.action || message) && open === null && selection.chosen.length === 0 && (
        <div className="sticky bottom-0 z-20 -mx-4 mt-6 -mb-5 border-t border-line bg-card px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:hidden">
          {writeFirst ? write("w-full") : button("w-full")}
        </div>
      )}

      <TripDialogs api={api} dialog={dialog} onClose={closeDialog} onDone={saved} finalFocus={focusBack} />
      <DeleteVoyage onTripPage open={erasing} onClose={() => setErasing(false)} finalFocus={() => eraser.current ?? true} onDone={() => router.push(`/admin/crm/prospects/${c.id}`)} v={{
        name: trip.destination ?? "Voyage", client: c.name, request_id: trip.travel_request_id,
        trip: { ...trip, cancelled: trip.status === "annule" },
        quotes: trip.quote ? [{ reference: trip.quote.reference, sent: true }] : [],
      }} />
      {composer}
    </div>
  );
}
