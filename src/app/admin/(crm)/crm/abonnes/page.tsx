import { crmFetch } from "@/lib/crm";
import { redirectApporteurs, settle } from "@/lib/crm-admin";
import type { SubscriberList } from "@/lib/crm-types";
import { CrmUnavailable } from "@/components/admin/crm/site-inbox-notice";
import { PageHeader } from "@/components/admin/page-header";
import { buttonVariants } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";
import { SubscribersTable } from "./subscribers-table";

export default async function SubscribersPage() {
  await redirectApporteurs();
  const { data: list } = await settle(crmFetch<SubscriberList>("/newsletter"));
  const confirmed = list?.data.some((s) => s.status === "confirmed");

  return (
    <div className="space-y-4">
      <PageHeader
        title="Abonnés"
        description={list && list.meta.total > list.data.length ? `Les ${list.data.length} plus récents sur ${list.meta.total}. L'export contient tous les confirmés.` : undefined}
        action={
          confirmed && (
            <a href="/admin/crm/abonnes/export" download className={cn(buttonVariants({ variant: "outline" }), "max-lg:h-11 max-sm:w-full")}>
              Exporter les confirmés
            </a>
          )
        }
      />
      {!list ? (
        <CrmUnavailable kept="Les abonnés enregistrés n'ont pas bougé." />
      ) : list.data.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center">
          <p className="font-medium">Personne ne s&apos;est encore inscrit.</p>
          <p className="mt-1 text-sm text-muted-foreground">Les adresses laissées au bas du site arrivent ici.</p>
        </div>
      ) : (
        <SubscribersTable rows={list.data} />
      )}
    </div>
  );
}
