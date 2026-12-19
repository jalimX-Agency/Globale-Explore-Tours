import Link from "next/link";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/admin/page-header";
import { Kpi } from "@/components/admin/ds/kpi";
import { Panel } from "@/components/admin/ds/panel";
import { buttonVariants } from "@/components/admin/ui/button";

const day = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const FOCUS = "rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

export default async function AdminDashboardPage() {
  const [destinations, regions, tours, pendingCount, unreadCount, pending, unread] = await Promise.all([
    db.destination.count(),
    db.region.count(),
    db.tour.count(),
    db.booking.count({ where: { status: "pending" } }),
    db.contactMessage.count({ where: { read: false } }),
    db.booking.findMany({
      where: { status: "pending" },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, firstName: true, lastName: true, createdAt: true, tour: { select: { name: true } } },
    }),
    db.contactMessage.findMany({
      where: { read: false },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, name: true, subject: true, createdAt: true },
    }),
  ]);

  const content = [
    { label: "Destinations", value: destinations, href: "/admin/destinations" },
    { label: "Régions", value: regions, href: "/admin/regions" },
    { label: "Voyages", value: tours, href: "/admin/destinations" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Site web public"
        action={
          <a href="/" target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
            Voir le site
            <ArrowUpRight className="size-4" aria-hidden />
          </a>
        }
      />

      <div className="grid grid-cols-2 gap-4">
        <Link href="/admin/demandes" className={`grid ${FOCUS}`}>
          <Kpi label="Demandes en attente" value={pendingCount} tone={pendingCount > 0 ? "problem" : "neutral"} />
        </Link>
        <Link href="/admin/messages" className={`grid ${FOCUS}`}>
          <Kpi label="Messages non lus" value={unreadCount} tone={unreadCount > 0 ? "problem" : "neutral"} />
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Demandes à traiter">
          <Queue
            href="/admin/demandes"
            empty="Aucune demande en attente."
            rows={pending.map((b) => ({
              id: b.id,
              title: `${b.firstName} ${b.lastName}`,
              detail: b.tour?.name ?? "Sur mesure",
              date: day(b.createdAt),
            }))}
          />
        </Panel>
        <Panel title="Messages à lire">
          <Queue
            href="/admin/messages"
            empty="Aucun message non lu."
            rows={unread.map((m) => ({ id: m.id, title: m.name, detail: m.subject || "Sans objet", date: day(m.createdAt) }))}
          />
        </Panel>
      </div>

      <Panel title="Contenu en ligne">
        <ul className="grid grid-cols-3 divide-x divide-line">
          {content.map((c) => (
            <li key={c.label}>
              <Link href={c.href} className={`block px-3 py-1 hover:bg-sunken ${FOCUS}`}>
                <span className="eyebrow block">{c.label}</span>
                <span className="font-display text-2xl font-medium tabular-nums">{c.value}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function Queue({
  rows,
  href,
  empty,
}: {
  rows: { id: string; title: string; detail: string; date: string }[];
  href: string;
  empty: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {empty}{" "}
        <Link href={href} className="font-medium text-foreground underline underline-offset-4">
          Voir tout
        </Link>
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={href} className={`flex items-center gap-3 py-2.5 hover:bg-sunken ${FOCUS}`}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{r.title}</span>
              <span className="block truncate text-xs text-muted-foreground">{r.detail}</span>
            </span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{r.date}</span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
