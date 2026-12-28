import { crmFetch } from "@/lib/crm";
import { redirectApporteurs, settle } from "@/lib/crm-admin";
import type { ApporteurRow } from "@/lib/crm-types";
import { ApporteurTable } from "@/components/admin/crm/apporteur/apporteur-table";
import { CrmUnavailable } from "@/components/admin/crm/site-inbox-notice";
import { PageHeader } from "@/components/admin/page-header";

export default async function ApporteursPage() {
  await redirectApporteurs();
  const { data: list } = await settle(crmFetch<{ data: ApporteurRow[] }>("/apporteurs"));
  if (list) return <ApporteurTable rows={list.data} />;
  return (
    <div className="space-y-4">
      <PageHeader title="Apporteurs" />
      <CrmUnavailable kept="Rien n'a changé dans les commissions." />
    </div>
  );
}
