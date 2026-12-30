import { crmFetch } from "@/lib/crm";
import { settle } from "@/lib/crm-admin";
import type { Report } from "@/lib/crm-types";
import { readPeriod } from "@/lib/report";
import { ReportView } from "@/components/admin/crm/report/report-view";
import { CrmUnavailable } from "@/components/admin/crm/site-inbox-notice";
import { PageHeader } from "@/components/admin/page-header";

export default async function RapportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const period = readPeriod(await searchParams);
  const { from, to, month } = period;
  const { data } = await settle(crmFetch<Report>("/reports", { query: { from, to, month: month ?? undefined } }));
  if (!data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Rapports" />
        <CrmUnavailable kept="Vos chiffres n'ont pas changé." />
      </div>
    );
  }
  return <ReportView report={data} period={period} />;
}
