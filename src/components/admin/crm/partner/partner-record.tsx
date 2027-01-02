"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import type { PartnerContact, PartnerDetail, PartnerTrip } from "@/lib/crm-types";
import { didText, roleText } from "@/lib/partner";
import { frDay } from "@/lib/quote";
import { daysTo } from "@/lib/trip";
import { removeContact, saveContact, unlinkPartner } from "@/app/admin/(crm)/crm/agences/actions";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { Chip } from "@/components/admin/ds/chip";
import { Reach } from "@/components/admin/ds/reach";
import { ListLink } from "@/components/admin/list-link";
import { Button } from "@/components/admin/ui/button";
import { HelpButton } from "@/components/admin/help/help";
import { CARD, H2 } from "../apporteur/commission-parts";
import { TripChip } from "../trip/trip-block";
import { ContactDialog } from "./contact-dialog";
import { LinkTripDialog } from "./link-trip-dialog";
import { PartnerDialog } from "./partner-dialog";
import { ConfirmArchive, ConfirmErase, usePartners } from "./use-partners";

type Asked = { kind: "edit"; at?: "conditions" } | { kind: "contact"; c?: PartnerContact } | { kind: "trip" };

function day(t: PartnerTrip): string {
  if (!t.departure_on || !t.return_on) return "Dates à préciser";
  if (t.status === "termine") return `Rentré le ${frDay(t.return_on)}`;
  if (t.status === "annule") return `Prévu le ${frDay(t.departure_on)}`;
  return daysTo(t.departure_on) > 0 ? `Départ le ${frDay(t.departure_on)}` : `Retour le ${frDay(t.return_on)}`;
}

function Trips({ list }: { list: PartnerTrip[] }) {
  return (
    <ul>
      {list.map((t) => (
        <li key={t.id} className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 border-t border-line px-4 py-2.5 text-sm hover:bg-sunken/60 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_6rem]">
          <span className="min-w-0">
            <Link href={`/admin/crm/dossiers/${t.id}`} className="font-medium break-words after:absolute after:inset-0">{t.client}</Link>
            <span className="block text-[13px] break-words text-muted-foreground">{t.destination ?? "Voyage"} · <span className="whitespace-nowrap">{t.reference}</span></span>
          </span>
          <span className="text-[13px] text-muted-foreground max-sm:col-start-1 max-sm:row-start-2">{didText(t.role)}{t.partner_reference && ` · réf. ${t.partner_reference}`}<span className="block tabular-nums">{day(t)}</span></span>
          <span className="justify-self-end"><TripChip status={t.status} /></span>
        </li>
      ))}
    </ul>
  );
}

export function PartnerRecord({ p }: { p: PartnerDetail }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<{ asked: Asked; n: number; open: boolean } | null>(null);
  const [asking, setAsking] = useState<"archive" | "delete" | null>(null);
  const [pending, start] = useTransition();
  const bulk = usePartners((action) => { if (action === "delete") router.push("/admin/crm/agences"); });
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trips = p.running_trips.length + p.past_trips.length;
  const self = [{ id: p.id, name: p.name, trips, running: p.running_trips.length }];

  const ask = (asked: Asked, e: React.MouseEvent<HTMLElement>) => {
    opener.current = e.currentTarget;
    setDialog((d) => ({ asked, n: (d?.n ?? 0) + 1, open: true }));
  };
  const close = () => setDialog((d) => d && { ...d, open: false });
  const finalFocus = () => (opener.current?.isConnected ? opener.current : (heading.current ?? true));
  const shared = { open: !!dialog?.open, onClose: close };
  const asked = dialog?.asked;

  /** One quiet change with its way back. */
  const act = (work: () => Promise<{ error?: string }>, said: string, undo?: () => Promise<{ error?: string }>) =>
    start(async () => {
      try {
        const res = await work();
        if (res.error) return void toast.error(res.error);
        toast.success(said, undo && { action: { label: "Défaire", onClick: () => act(undo, "C'est défait.") } });
      } catch (e) {
        unstable_rethrow(e);
        toast.error("Le CRM n'a pas répondu. Rien n'a été confirmé : réessayez.");
      }
    });

  function drop(c: PartnerContact) {
    const { id, ...values } = c;
    act(() => removeContact(p.id, id), `${c.name} : supprimé des contacts.`, () => saveContact(p.id, null, values));
    heading.current?.focus({ preventScroll: true });
  }

  return (
    <div className="space-y-4">
      <div className="max-lg:hidden"><AdminBreadcrumb items={[{ label: "CRM", href: "/admin/crm" }, { label: "Agences partenaires", href: "/admin/crm/agences" }, { label: p.name }]} /></div>
      <ListLink href="/admin/crm/agences" className="-mt-3 -mb-2 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground lg:hidden"><ArrowLeft aria-hidden className="size-4" />Agences partenaires</ListLink>

      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
          <h1 ref={heading} tabIndex={-1} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-[25px] leading-tight font-medium outline-none sm:text-[30px]">
            <span className="min-w-0 break-words">{p.name}</span>
            {p.archived && <Chip tone="warn" className="font-sans">Archivée</Chip>}
          </h1>
          <HelpButton />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{[p.country, ...roleText(p.roles)].filter(Boolean).join(" · ")}</p>
        </div>
        <Button variant="outline" className="shrink-0 max-lg:h-11" onClick={(e) => ask({ kind: "edit" }, e)}><Pencil aria-hidden />Modifier</Button>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <section aria-labelledby="contacts" className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
              <h2 id="contacts" className={H2}>Contacts</h2>
              <Button variant="outline" className="max-lg:h-11" onClick={(e) => ask({ kind: "contact" }, e)}><Plus aria-hidden /><span>Ajouter<span className="max-sm:sr-only"> un contact</span></span></Button>
            </div>
            {p.contacts.length === 0 ? <p className="px-4 pb-4 text-sm text-muted-foreground">Aucun contact. Ajoutez au moins une personne à joindre.</p> : (
              <ul>
                {p.contacts.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-t border-line px-4 py-3 text-sm">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="font-medium break-words">{c.name}{c.job && <span className="font-normal text-muted-foreground"> · {c.job}</span>}</p>
                      {c.urgent && <p className="text-[13px] font-semibold text-destructive">Urgence pendant les voyages</p>}
                      <p className="text-[13px] break-words text-muted-foreground tabular-nums">{[c.phone, c.email].filter(Boolean).join(" · ")}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 max-sm:w-full">
                      <Reach labels className="max-sm:w-full max-sm:[&>*]:min-h-11 max-sm:[&>*]:flex-auto max-sm:[&>*]:px-2" name={c.name} phone={c.phone} email={c.email} />
                      <Button variant="ghost" size="sm" className="max-lg:h-11" aria-label={`Modifier ${c.name}`} onClick={(e) => ask({ kind: "contact", c }, e)}>Modifier</Button>
                      <Button variant="ghost" size="sm" className="max-lg:h-11" disabled={pending} aria-label={`Supprimer ${c.name}`} onClick={() => drop(c)}>Supprimer</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="en-cours" className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
              <h2 id="en-cours" className={H2}>Dossiers en cours</h2>
              {!p.archived && <Button variant="outline" className="max-lg:h-11" onClick={(e) => ask({ kind: "trip" }, e)}><Plus aria-hidden /><span>Lier<span className="max-sm:sr-only"> un dossier</span></span></Button>}
            </div>
            {p.running_trips.length ? <Trips list={p.running_trips} /> : <p className="px-4 pb-4 text-sm text-muted-foreground">Aucun voyage en cours avec cette agence.</p>}
          </section>

          {p.past_trips.length > 0 && (
            <section aria-labelledby="passes" className={CARD}>
              <h2 id="passes" className={`${H2} px-4 py-3`}>Dossiers passés</h2>
              <Trips list={p.past_trips} />
            </section>
          )}
        </div>

        <div className="min-w-0 space-y-4">
          <section className={CARD}>
            <h2 className={`${H2} px-4 pt-3 pb-1`}>Conditions</h2>
            {p.conditions ? <p className="px-4 pb-4 text-sm break-words whitespace-pre-line">{p.conditions}</p>
              : <p className="px-4 pb-3 text-sm text-muted-foreground">Rien de noté. <Button variant="link" className="h-auto px-1 max-lg:min-h-11" onClick={(e) => ask({ kind: "edit", at: "conditions" }, e)}>Écrire les conditions</Button></p>}
          </section>
          {p.notes && (
            <section className={CARD}>
              <h2 className={`${H2} px-4 pt-3 pb-1`}>Notes</h2>
              <p className="px-4 pb-4 text-sm break-words whitespace-pre-line">{p.notes}</p>
            </section>
          )}
          <div className="flex flex-wrap gap-2">
            {p.archived
              ? <Button variant="outline" className="max-lg:h-11" disabled={bulk.pending} onClick={() => bulk.run(self, "restore")}>Remettre dans la liste</Button>
              : <Button variant="outline" className="max-lg:h-11" disabled={bulk.pending} onClick={() => (p.running_trips.length ? setAsking("archive") : bulk.run(self, "archive"))}>Archiver</Button>}
            {trips === 0 && <Button variant="destructive" className="max-lg:h-11" disabled={bulk.pending} onClick={() => setAsking("delete")}>Supprimer</Button>}
          </div>
        </div>
      </div>

      {asked?.kind === "edit" && <PartnerDialog key={dialog!.n} {...shared} finalFocus={finalFocus} p={p} at={asked.at} onSaved={close} />}
      {asked?.kind === "contact" && <ContactDialog key={dialog!.n} {...shared} finalFocus={finalFocus} partnerId={p.id} c={asked.c} onSaved={() => { toast.success("Contact enregistré."); close(); }} />}
      {asked?.kind === "trip" && (
        <LinkTripDialog key={dialog!.n} {...shared} finalFocus={finalFocus} p={p} onSaved={(trip) => {
          toast.success(`${trip.label} : lié.`, { action: { label: "Défaire", onClick: () => act(() => unlinkPartner(trip.value, p.id), "C'est défait.") } });
          close();
        }} />
      )}
      {asking === "archive" && <ConfirmArchive list={self} onClose={() => setAsking(null)} onConfirm={() => { setAsking(null); bulk.run(self, "archive"); }} />}
      {asking === "delete" && <ConfirmErase list={self} onClose={() => setAsking(null)} onConfirm={() => { setAsking(null); bulk.run(self, "delete"); }} />}
    </div>
  );
}
