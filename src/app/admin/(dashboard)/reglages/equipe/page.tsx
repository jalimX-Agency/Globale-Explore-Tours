import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, hasCrmAccess } from "@/lib/auth";
import type { Person } from "@/lib/account";
import { crmFetch } from "@/lib/crm";
import { settle } from "@/lib/crm-admin";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { PageHeader } from "@/components/admin/page-header";
import { TeamList } from "@/components/admin/account/team-list";

export default async function TeamPage() {
  if (!hasCrmAccess(await getServerSession(authOptions))) notFound();
  const { data, error } = await settle(crmFetch<{ data: Person[] }>("/team"));
  return (
    <div className="max-w-5xl space-y-5">
      <AdminBreadcrumb items={[{ label: "Réglages", href: "/admin/reglages" }, { label: "Équipe et accès" }]} />
      {error ? (
        <>
          <PageHeader title="Équipe et accès" />
          <p role="alert" className="rounded-xl border border-line bg-card p-5">Le CRM ne répond pas. Rechargez la page dans un moment.</p>
        </>
      ) : <TeamList people={data!.data} />}
    </div>
  );
}
