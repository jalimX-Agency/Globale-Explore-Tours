import { crmFetch } from "@/lib/crm";
import { redirectApporteurs, settle } from "@/lib/crm-admin";
import { countWaiting } from "@/lib/crm-intake";
import type { Paginated, SiteRequest } from "@/lib/crm-types";
import { PageHeader } from "@/components/admin/page-header";
import { CrmUnavailable, WaitingNotice } from "@/components/admin/crm/site-inbox-notice";
import { DemandesTable } from "./demandes-table";

export default async function DemandesPage() {
  await redirectApporteurs();
  const [list, waiting] = await Promise.all([
    settle(crmFetch<Paginated<SiteRequest>>("/requests", { query: { source: "site", sort: "recent", per_page: 200 } })),
    countWaiting(),
  ]);
  const shown = list.data?.data.length ?? 0;
  const total = list.data?.meta.total ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Demandes"
        description={
          !list.data
            ? undefined
            : total > shown
              ? `${shown} plus récentes sur ${total} demandes du site`
              : `${total} demande${total > 1 ? "s" : ""} du site`
        }
      />
      <WaitingNotice waiting={waiting} />
      {list.data ? (
        <DemandesTable key={list.data.data.map((r) => r.id).join()} data={list.data.data} />
      ) : (
        <CrmUnavailable />
      )}
    </div>
  );
}
