import { notFound } from "next/navigation";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { redirectApporteurs, settle } from "@/lib/crm-admin";
import type { ApporteurDetail } from "@/lib/crm-types";
import { ApporteurRecord } from "@/components/admin/crm/apporteur/apporteur-record";
import { CrmUnavailable } from "@/components/admin/crm/site-inbox-notice";
import { PageHeader } from "@/components/admin/page-header";

export default async function ApporteurPage({ params }: { params: Promise<{ id: string }> }) {
  await redirectApporteurs();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { data: a } = await settle(crmFetch<ApporteurDetail>(`/apporteurs/${id}`).catch((e) => {
    if (e instanceof CrmApiError && e.status === 404) notFound();
    throw e;
  }));
  if (a) return <ApporteurRecord a={a} />;
  return (
    <div className="space-y-4">
      <PageHeader title="Apporteurs" />
      <CrmUnavailable kept="Rien n'a changé dans les commissions." />
    </div>
  );
}
