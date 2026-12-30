import { notFound } from "next/navigation";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { redirectApporteurs, settle } from "@/lib/crm-admin";
import type { PartnerDetail } from "@/lib/crm-types";
import { PartnerRecord } from "@/components/admin/crm/partner/partner-record";
import { CrmUnavailable } from "@/components/admin/crm/site-inbox-notice";
import { PageHeader } from "@/components/admin/page-header";

export default async function AgencePage({ params }: { params: Promise<{ id: string }> }) {
  await redirectApporteurs();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { data: p } = await settle(crmFetch<PartnerDetail>(`/partners/${id}`).catch((e) => {
    if (e instanceof CrmApiError && e.status === 404) notFound();
    throw e;
  }));
  if (p) return <PartnerRecord key={p.id} p={p} />;
  return (
    <div className="space-y-4">
      <PageHeader title="Agences partenaires" />
      <CrmUnavailable kept="Rien n'a changé dans vos agences." />
    </div>
  );
}
