import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { TripDetail } from "@/lib/crm-types";
import { frDay } from "@/lib/quote";
import { count, methodLabel, money, tripDates } from "@/lib/trip";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { ListLink } from "@/components/admin/list-link";
import { TripChip } from "./trip-block";

/** A trip whose client was erased: read only, kept for the accounts. */
export function AnonymousTrip({ trip: t }: { trip: TripDetail }) {
  return (
    <div className="max-w-3xl">
      <div className="max-lg:hidden"><AdminBreadcrumb items={[{ label: "CRM", href: "/admin/crm" }, { label: "Dossiers de voyage", href: "/admin/crm/dossiers" }, { label: t.reference }]} /></div>
      <ListLink href="/admin/crm/dossiers" className="-mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground lg:hidden"><ArrowLeft aria-hidden className="size-4" />Dossiers de voyage</ListLink>
      <section className="overflow-clip rounded-xl border border-line bg-card lg:mt-4">
        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <h1 className="min-w-0 font-display text-[23px] leading-tight font-medium break-words sm:text-[26px]">{t.destination ?? "Voyage"}</h1>
            <TripChip status={t.status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground tabular-nums">{tripDates(t)} · {count(t.travelers_count, "voyageur")} · <span className="whitespace-nowrap">{t.reference}</span></p>
          <p className="mt-3 text-sm">Les données du client ont été effacées : ce dossier garde les dates et les montants, et ne change plus. <Link href={`/admin/crm/prospects/${t.contact.id}`} className="font-medium underline underline-offset-4">Ses autres voyages</Link></p>
        </div>
        <dl className="grid grid-cols-2 divide-x divide-line border-t border-line">
          {[["Prix", money(t.total_cents)], ["Reçu", t.payment_unknown ? "Inconnu" : money(t.paid_cents)]].map(([label, value]) => (
            <div key={label} className="px-4 py-3 sm:px-5"><dt className="text-[13px] text-muted-foreground">{label}</dt><dd className="text-[19px] font-semibold tabular-nums">{value}</dd></div>
          ))}
        </dl>
        <ul>
          {t.payments.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-4 border-t border-line px-4 py-3 text-sm tabular-nums sm:px-5"><span><span className="text-muted-foreground">{frDay(p.received_on)}</span> {methodLabel(p.method)}</span><span className="font-semibold">{money(p.amount_cents)}</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
