import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, hasCrmAccess } from "@/lib/auth";
import { crmFetch } from "@/lib/crm";
import { settle } from "@/lib/crm-admin";
import type { BankSettings } from "@/lib/crm-types";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { PageHeader } from "@/components/admin/page-header";
import { BankPanel } from "@/components/admin/settings/bank-panel";

export default async function BankPage() {
  if (!hasCrmAccess(await getServerSession(authOptions))) notFound();
  const { data, error } = await settle(crmFetch<BankSettings>("/bank-account"));
  return (
    <div className="max-w-3xl space-y-5">
      <AdminBreadcrumb items={[{ label: "Réglages", href: "/admin/reglages" }, { label: "Compte bancaire" }]} />
      <PageHeader title="Compte bancaire" description="Le compte sur lequel vos clients versent l'acompte et le solde." />
      {error ? <p role="alert" className="rounded-xl border border-line bg-card p-5">Le CRM ne répond pas. Rechargez la page dans un moment.</p> : <BankPanel {...data!} />}
    </div>
  );
}
