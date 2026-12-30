import { crmFetch } from "@/lib/crm";
import { redirectApporteurs, settle } from "@/lib/crm-admin";
import type { PartnerRow } from "@/lib/crm-types";
import { PartnerTable } from "@/components/admin/crm/partner/partner-table";
import { CrmUnavailable } from "@/components/admin/crm/site-inbox-notice";
import { PageHeader } from "@/components/admin/page-header";

export default async function AgencesPage() {
  await redirectApporteurs();
  const { data: list } = await settle(crmFetch<{ data: PartnerRow[] }>("/partners"));
  if (list) return <PartnerTable rows={list.data} />;
  return (
    <div className="space-y-4">
      <PageHeader title="Agences partenaires" />
      <CrmUnavailable kept="Rien n'a changé dans vos agences." />
    </div>
  );
}
