import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, hasCrmAccess } from "@/lib/auth";
import { crmFetch } from "@/lib/crm";
import { canBackUp, settle } from "@/lib/crm-admin";
import { DAYS, journalHref, KINDS, PERIODS, type JournalFilters, type JournalPage } from "@/lib/journal";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { JournalFilterBar } from "@/components/admin/journal/journal-filters";
import { ExportAll, JournalList } from "@/components/admin/journal/journal-list";
import { PageHeader } from "@/components/admin/page-header";
import { buttonVariants } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";

export default async function JournalPageView({ searchParams }: { searchParams: Promise<{ type?: string; personne?: string; jours?: string; q?: string; page?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!hasCrmAccess(session)) notFound();
  const s = await searchParams;
  const f: JournalFilters = {
    kind: KINDS.find((k) => k.value === s.type)?.value,
    person: /^(site|auto|\d{1,9})$/.test(s.personne ?? "") ? s.personne : undefined,
    days: PERIODS.find((p) => String(p.value) === s.jours)?.value ?? DAYS,
    q: s.q?.trim().slice(0, 100) || undefined,
  };
  const { data, error } = await settle(crmFetch<JournalPage>("/journal", { query: { ...f, page: Number(s.page) || undefined } }));
  const year = f.days === 365;

  return (
    <div className="max-w-5xl space-y-5">
      <AdminBreadcrumb items={[{ label: "Réglages", href: "/admin/reglages" }, { label: "Journal" }]} />
      <PageHeader
        title="Journal"
        description="Qui a fait quoi, et quand. Personne ne peut le modifier. Chaque ligne s'efface seule après 12 mois."
        action={data && data.meta.total > 0 ? <ExportAll filters={f} total={data.meta.total} /> : undefined}
      />
      {error ? (
        <p role="alert" className="rounded-xl border border-line bg-card p-5">Le CRM ne répond pas. Rechargez la page dans un moment.</p>
      ) : (
        <>
          <JournalFilterBar filters={f} people={data!.meta.people} />
          {data!.data.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center">
              <p className="font-medium">{year ? "Rien pour ces choix." : "Rien pour ces choix sur cette période."}</p>
              <p className="mt-1 text-sm text-muted-foreground">{year ? "Le journal ne remonte pas plus loin." : "C'est peut-être plus ancien."}</p>
              <Link href={year ? journalHref({}) : journalHref({ ...f, days: 365 })} className={cn(buttonVariants({ variant: "outline" }), "mt-4 max-lg:h-11")}>{year ? "Tout afficher" : "Chercher sur 12 mois"}</Link>
            </div>
          ) : (
            <JournalList key={journalHref({ ...f, page: data!.meta.page })} lines={data!.data} keeper={canBackUp(session)} />
          )}
          {data!.meta.last_page === 1 && data!.meta.total > 0 && <p className="text-sm text-muted-foreground tabular-nums">{data!.meta.total} action{data!.meta.total > 1 ? "s" : ""}</p>}
          {data!.meta.last_page > 1 && (
            <nav className="flex flex-wrap items-center justify-between gap-2 text-sm" aria-label="Pagination">
              <span className="text-muted-foreground tabular-nums">{data!.meta.total} actions, page {data!.meta.page} sur {data!.meta.last_page}</span>
              <span className="flex gap-2">
                {data!.meta.page > 1 && <Link href={journalHref({ ...f, page: data!.meta.page - 1 })} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "max-lg:h-11")}>Plus récent</Link>}
                {data!.meta.page < data!.meta.last_page && <Link href={journalHref({ ...f, page: data!.meta.page + 1 })} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "max-lg:h-11")}>Plus ancien</Link>}
              </span>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
