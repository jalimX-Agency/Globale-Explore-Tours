import Link from "next/link";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { db } from "@/lib/db";
import { crmFetch } from "@/lib/crm";
import { settle } from "@/lib/crm-admin";
import type { Paginated, SiteMessageList, SiteRequest } from "@/lib/crm-types";
import { PageHeader } from "@/components/admin/page-header";
import { Kpi } from "@/components/admin/ds/kpi";
import { Panel } from "@/components/admin/ds/panel";
import { buttonVariants } from "@/components/admin/ui/button";

const day = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const FOCUS = "rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

export default async function AdminDashboardPage() {
  const [destinations, regions, tours, requests, messages] = await Promise.all([
    db.destination.count(),
    db.region.count(),
    db.tour.count(),
    settle(crmFetch<Paginated<SiteRequest>>("/requests", { query: { source: "site", stage: "nouveau", sort: "recent", per_page: 5 } })),
    settle(crmFetch<SiteMessageList>("/messages")),
  ]);
  const pending = requests.data?.data ?? [];
  const pendingCount = requests.data?.meta.total ?? 0;
  const unread = messages.data?.data.filter((m) => !m.read).slice(0, 5) ?? [];
  const unreadCount = messages.data?.meta.unread ?? 0;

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
        <Link href="/admin/crm/demandes" className={`grid ${FOCUS}`}>
          <Kpi label="Nouvelles demandes" value={requests.data ? pendingCount : "—"} tone={pendingCount > 0 ? "problem" : "neutral"} />
        </Link>
        <Link href="/admin/crm/messages" className={`grid ${FOCUS}`}>
          <Kpi label="Messages non lus" value={messages.data ? unreadCount : "—"} tone={unreadCount > 0 ? "problem" : "neutral"} />
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Demandes à traiter">
          <Queue
            href="/admin/crm/demandes"
            empty={requests.error ? "Le CRM ne répond pas." : "Aucune nouvelle demande."}
            rows={pending.map((r) => ({
              id: String(r.id),
              title: r.contact_name,
              detail: r.destination ?? "Sur mesure",
              date: day(new Date(r.created_at)),
            }))}
          />
        </Panel>
        <Panel title="Messages à lire">
          <Queue
            href="/admin/crm/messages"
            empty={messages.error ? "Le CRM ne répond pas." : "Aucun message non lu."}
            rows={unread.map((m) => ({ id: String(m.id), title: m.name, detail: m.subject || "Sans objet", date: day(new Date(m.received_at)) }))}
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
          <Link href={`${href}?id=${r.id}`} className={`flex items-center gap-3 py-2.5 hover:bg-sunken ${FOCUS}`}>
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
