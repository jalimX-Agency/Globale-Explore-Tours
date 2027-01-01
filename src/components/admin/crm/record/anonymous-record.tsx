import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ContactDetail } from "@/lib/crm-types";
import { fullDay } from "@/lib/personal-data";
import { count, money, tripDates } from "@/lib/trip";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { Chip } from "@/components/admin/ds/chip";
import { ListLink } from "@/components/admin/list-link";
import { TripChip } from "../trip/trip-block";

/** What is left of a client whose data was erased: trips and amounts, for the reports. */
export function AnonymousRecord({ c }: { c: ContactDetail }) {
  return (
    <div className="max-w-3xl">
      <div className="max-lg:hidden">
        <AdminBreadcrumb items={[{ label: "CRM", href: "/admin/crm" }, { label: "Prospects & clients", href: "/admin/crm/prospects" }, { label: "Client anonymisé" }]} />
      </div>
      <ListLink href="/admin/crm/prospects" className="-mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground lg:hidden">
        <ArrowLeft aria-hidden className="size-4" />
        Prospects & clients
      </ListLink>
      <h1 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-[25px] leading-tight font-medium sm:text-[30px] lg:mt-3">
        Client anonymisé <Chip className="font-sans">N° {c.id}</Chip>
      </h1>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">Ses données personnelles ont été effacées le {fullDay(c.anonymized_at!)}. Les montants restent pour les rapports.</p>
      <section aria-labelledby="voyages" className="mt-5 overflow-clip rounded-xl border border-line bg-card">
        <h2 id="voyages" className="px-4 py-3.5 font-display text-[17px] leading-tight font-medium sm:px-5">Voyages</h2>
        <ul>
          {(c.trip_files ?? []).map((t) => (
            <li key={t.id} className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line px-4 py-3 text-sm hover:bg-sunken/60 sm:px-5">
              <div className="min-w-0">
                <Link href={`/admin/crm/dossiers/${t.id}`} className="font-semibold outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-brand-accent focus-visible:after:ring-inset">{t.destination ?? "Voyage"}</Link>
                <p className="text-[13px] text-muted-foreground tabular-nums">{tripDates(t)} · {count(t.travelers_count, "voyageur")}</p>
              </div>
              <div className="flex items-center gap-3 tabular-nums">{t.payment_unknown ? money(t.total_cents) : `${money(t.paid_cents)} payés`}<TripChip status={t.status} /></div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
