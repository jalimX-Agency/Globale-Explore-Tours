import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { ChevronRight } from "lucide-react";
import { authOptions, isCrmOnly } from "@/lib/auth";
import { crmFetch } from "@/lib/crm";
import { frDate, type EmailTemplateList } from "@/lib/crm-types";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { Chip } from "@/components/admin/ds/chip";
import { PageHeader } from "@/components/admin/page-header";

export default async function TemplatesPage() {
  if (isCrmOnly(await getServerSession(authOptions))) notFound();
  const { data, review_link } = await crmFetch<EmailTemplateList>("/email-templates");
  const groups = [...new Set(data.map((t) => t.group))];

  return (
    <div className="max-w-3xl space-y-5">
      <AdminBreadcrumb items={[{ label: "Réglages", href: "/admin/reglages" }, { label: "Modèles d'emails" }]} />
      <PageHeader title="Modèles d'emails" description="Un seul email part tout seul : l'accusé de réception. Les autres attendent toujours que vous cliquiez sur Envoyer." />
      {groups.map((g) => (
        <section key={g} aria-labelledby={`g-${g}`}>
          <h2 id={`g-${g}`} className="eyebrow mb-2">{g}</h2>
          <ul className="divide-y divide-line overflow-clip rounded-xl border border-line bg-card">
            {data.filter((t) => t.group === g).map((t) => (
              <li key={t.key}>
                <Link href={`/admin/crm/modeles/${t.key}`} className="flex min-h-14 items-center gap-3 px-4 py-3 outline-none hover:bg-sunken/60 focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-inset sm:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold max-lg:text-base">{t.name}</span>
                    <span className="block text-[13px] text-muted-foreground">
                      {t.when}{t.updated_at && ` · modifié le ${frDate(t.updated_at)}${t.updated_by ? ` par ${t.updated_by}` : ""}`}
                    </span>
                    {t.key === "merci" && !review_link && <span className="mt-0.5 block text-[13px] font-medium text-[var(--color-status-warning-text)]">Il manque le lien de vos avis Google.</span>}
                  </span>
                  {t.automatic && <Chip tone="info">Part tout seul</Chip>}
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
