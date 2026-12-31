import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import type { Backups } from "@/lib/backup";
import { crmFetch } from "@/lib/crm";
import { canBackUp, settle } from "@/lib/crm-admin";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { PageHeader } from "@/components/admin/page-header";
import { BackupsPanel } from "@/components/admin/backups/backups-panel";

export const maxDuration = 120; // its actions: a step of a copy or of a return

export default async function BackupsPage() {
  if (!canBackUp(await getServerSession(authOptions))) notFound();
  const { data, error } = await settle(crmFetch<Backups>("/backups"));
  return (
    <div className="max-w-6xl space-y-5">
      <AdminBreadcrumb items={[{ label: "Réglages", href: "/admin/reglages" }, { label: "Sauvegardes" }]} />
      {error ? (
        <>
          <PageHeader title="Sauvegardes" />
          <p role="alert" className="rounded-xl border border-line bg-card p-5">Le CRM ne répond pas. Rechargez la page dans un moment. S&apos;il ne revient pas, suivez votre fiche de secours.</p>
        </>
      ) : <BackupsPanel b={data!} />}
    </div>
  );
}
