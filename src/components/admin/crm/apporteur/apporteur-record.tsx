"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, Pencil } from "lucide-react";
import type { ApporteurDetail, CommissionLine, Payout } from "@/lib/crm-types";
import { accessText, rate, sumOf } from "@/lib/commission";
import { frDay } from "@/lib/quote";
import { count, money } from "@/lib/trip";
import { deletePayout, sendAccess } from "@/app/admin/(crm)/crm/apporteurs/actions";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { Chip } from "@/components/admin/ds/chip";
import { CopyButton } from "@/components/admin/ds/copy-button";
import { ListLink } from "@/components/admin/list-link";
import { Button } from "@/components/admin/ui/button";
import { ConfirmDelete, SelectAll, SelectionBar, SelectRow, useSelection } from "../selection";
import { ApporteurDialog } from "./apporteur-dialog";
import { CloseAccess, useAccess } from "./close-access";
import { HelpButton } from "@/components/admin/help/help";
import { CARD, CommissionRow, CommissionTotalsRow, H2, PayoutsCard, UpcomingCard } from "./commission-parts";
import { PayDialog } from "./pay-dialog";

type Asked = { kind: "edit"; invite: boolean } | { kind: "pay"; lines: CommissionLine[] };

export function ApporteurRecord({ a }: { a: ApporteurDetail }) {
  const [dialog, setDialog] = useState<{ asked: Asked; n: number; open: boolean } | null>(null);
  const [closing, setClosing] = useState(false);
  const [removing, setRemoving] = useState<Payout | null>(null);
  const [pending, start] = useTransition();
  const access = useAccess();
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const due = a.due.map((l) => ({ ...l, id: l.trip_id }));
  const selection = useSelection(due);
  const chosen = sumOf(selection.chosen);

  const ask = (asked: Asked, e: React.MouseEvent<HTMLElement>) => {
    opener.current = e.currentTarget;
    setDialog((d) => ({ asked, n: (d?.n ?? 0) + 1, open: true }));
  };
  const close = () => setDialog((d) => d && { ...d, open: false });
  // The button may be gone once everything is paid: the focus then goes to the name.
  const finalFocus = () => (opener.current?.isConnected ? opener.current : (heading.current ?? true));

  function invite() {
    start(async () => {
      try {
        const res = await sendAccess(a.id);
        if (!res.ok) toast.error(res.error);
        else if (res.mailed) toast.success(`Lien envoyé à ${a.email}. Il est valable 7 jours.`);
        else toast.error("L'email n'est pas parti. Vérifiez l'adresse, puis réessayez.");
      } catch {
        toast.error("Le CRM n'a pas répondu. Réessayez.");
      }
    });
  }

  function remove(p: Payout) {
    setRemoving(null);
    start(async () => {
      try {
        const res = await deletePayout(a.id, p.id);
        if (!res.ok) return void toast.error(res.error);
        toast.success(`Versement de ${money(p.amount_cents)} supprimé.`);
        heading.current?.focus();
      } catch {
        toast.error("Le CRM n'a pas répondu. Rien n'a été confirmé : réessayez.");
      }
    });
  }

  const list = (path: string, n: number, filter = true) => n === 0 ? "0" : (
    <Link href={`/admin/crm/${path}?${filter ? "filter=tous&" : ""}apporteur=${a.id}`} className="inline-flex items-center underline underline-offset-4 max-lg:min-h-11">{n}</Link>
  );
  const FACT = "flex min-h-10 items-center justify-between gap-4 border-t border-line px-4 py-1.5 max-lg:min-h-11";
  const facts: { label: string; value: string | null; copy?: boolean }[] = [
    { label: "Email", value: a.email, copy: true },
    { label: "Téléphone", value: a.phone, copy: true },
    { label: "Commission", value: `${rate(a.commission_rate_bp)} du prix de vente` },
  ];
  // The address needs the whole width of the column: labels sit above the values.

  const asked = dialog?.asked;

  return (
    <div className="space-y-4">
      <div className="max-lg:hidden"><AdminBreadcrumb items={[{ label: "CRM", href: "/admin/crm" }, { label: "Apporteurs", href: "/admin/crm/apporteurs" }, { label: a.name }]} /></div>
      <ListLink href="/admin/crm/apporteurs" className="-mt-3 -mb-2 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground lg:hidden"><ArrowLeft aria-hidden className="size-4" />Apporteurs</ListLink>

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
        <h1 ref={heading} tabIndex={-1} className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-[25px] leading-tight font-medium outline-none sm:text-[30px]">
          <span className="min-w-0 break-words">{a.name}</span>
          {!a.active && <Chip tone="warn" className="font-sans">Désactivé</Chip>}
        </h1>
        <HelpButton />
        </div>
        <Button variant="outline" className="max-lg:h-11" onClick={(e) => ask({ kind: "edit", invite: false }, e)}><Pencil aria-hidden />Modifier</Button>
      </header>

      <CommissionTotalsRow t={a} />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <section aria-labelledby="a-verser" className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <h2 id="a-verser" className={H2}>À verser</h2>
              {a.due_cents > 0 && <Button variant={selection.chosen.length ? "outline" : "accent"} className="max-lg:h-11 max-sm:w-full" onClick={(e) => ask({ kind: "pay", lines: a.due }, e)}>Verser {money(a.due_cents)}</Button>}
            </div>
            {due.length === 0 ? <p className="px-4 pb-4 text-sm text-muted-foreground">{a.payouts.length ? "Tout est versé." : "Aucun voyage payé en entier pour le moment."}</p> : (
              <>
                {due.length > 1 && (
                  <label className="flex min-h-10 cursor-pointer items-center gap-3 border-t border-line bg-sunken px-4 text-[13px] text-muted-foreground max-lg:min-h-11">
                    <SelectAll selection={selection} /><span aria-hidden>Tout sélectionner</span>
                  </label>
                )}
                <ul>
                  {due.map((l) => <CommissionRow key={l.id} l={l} ticked={selection.has(l.id)} box={due.length > 1 && <SelectRow selection={selection} id={l.id} name={`${l.client}, ${money(l.amount_cents)}`} />} />)}
                </ul>
                {a.due_cents < 0 && <p className="border-t border-line px-4 py-3 text-sm text-muted-foreground">Ce montant se déduira du prochain versement.</p>}
              </>
            )}
          </section>
          <UpcomingCard lines={a.upcoming} target="À verser" />
          <PayoutsCard payouts={a.payouts} action={(p) => (
            <Button size="sm" variant="ghost" className="mt-2 -ml-2 text-destructive hover:bg-destructive/10 hover:text-destructive max-lg:h-11" disabled={pending} onClick={() => setRemoving(p)}>Supprimer ce versement</Button>
          )} />
        </div>

        <div className="min-w-0 space-y-4">
          <section className={CARD}>
            <h2 className={`${H2} px-4 py-3`}>Coordonnées</h2>
            <dl className="text-sm">
              {facts.map((f) => (
                <div key={f.label} className="border-t border-line px-4 py-2">
                  <dt className="text-[13px] text-muted-foreground">{f.label}</dt>
                  <dd className="flex min-w-0 items-center justify-between gap-1 font-medium"><span className="min-w-0 break-words">{f.value ?? "—"}</span>{f.copy && f.value && <CopyButton value={f.value} label={f.label} />}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className={CARD}>
            <h2 className={`${H2} px-4 py-3`}>Son activité</h2>
            <dl className="text-sm">
              {([["Clients et prospects", list("prospects", a.activity.clients)], ["Devis", list("devis", a.activity.quotes, false)], ["Dossiers de voyage", list("dossiers", a.activity.trips)], ["Emails envoyés", a.activity.emails]] as const).map(([label, value]) => (
                <div key={label} className={FACT}><dt className="text-muted-foreground">{label}</dt><dd className="font-medium tabular-nums">{value}</dd></div>
              ))}
            </dl>
            {a.active && a.activity.clients === 0 && <p className="border-t border-line px-4 py-3 text-[13px] text-muted-foreground">Pour lui confier un client : ouvrez la fiche du client, puis « Apporteur ».</p>}
          </section>
          <section data-tour="acces" className={CARD}>
            <h2 className={`${H2} px-4 pt-3`}>Accès au CRM</h2>
            <p className="px-4 pt-1 text-sm text-muted-foreground">
              {!a.active ? "Accès coupé. Ses clients et ses commissions sont gardés."
                : a.access === "none" ? "Sans accès. Attribuez-lui ses clients depuis leur fiche."
                  : `${accessText(a)}. Ne voit que ses clients, jamais les marges.`}
            </p>
            <div className="flex flex-wrap gap-2 p-4">
              {a.active && (a.access === "none"
                ? <Button variant="outline" className="max-lg:h-11" onClick={(e) => ask({ kind: "edit", invite: true }, e)}>Donner un accès</Button>
                : <Button variant="outline" className="max-lg:h-11" disabled={pending} onClick={invite}>{pending ? "Envoi…" : a.access === "never" ? "Envoyer un accès" : "Renvoyer un accès"}</Button>)}
              {a.active
                ? <Button variant="destructive" className="max-lg:h-11" disabled={access.pending} onClick={() => setClosing(true)}>Désactiver</Button>
                : <Button variant="outline" className="max-lg:h-11" disabled={access.pending} onClick={() => access.run([a], true)}>Réactiver</Button>}
            </div>
          </section>
        </div>
      </div>

      <SelectionBar selection={selection}>
        <Button size="sm" variant="accent" disabled={chosen <= 0} onClick={(e) => ask({ kind: "pay", lines: selection.chosen }, e)}>Verser {money(chosen)}</Button>
      </SelectionBar>

      {asked?.kind === "edit" && <ApporteurDialog key={dialog!.n} open={dialog!.open} onClose={close} finalFocus={finalFocus} a={a} invite={asked.invite} onSaved={close} />}
      {asked?.kind === "pay" && <PayDialog key={dialog!.n} open={dialog!.open} onClose={close} finalFocus={finalFocus} person={a} lines={asked.lines} onSaved={() => { selection.clear(); close(); }} />}
      {closing && <CloseAccess people={[a]} onClose={() => setClosing(false)} onConfirm={() => { setClosing(false); access.run([a], false); }} />}
      {removing && (
        <ConfirmDelete title={`Supprimer le versement du ${frDay(removing.paid_on)} ?`} onClose={() => setRemoving(null)} onConfirm={() => remove(removing)}>
          <p>{money(removing.amount_cents)}, {count(removing.trips.length, "voyage")} : de nouveau dans « À verser ». À faire seulement si l&apos;argent n&apos;est pas parti.</p>
        </ConfirmDelete>
      )}
    </div>
  );
}
