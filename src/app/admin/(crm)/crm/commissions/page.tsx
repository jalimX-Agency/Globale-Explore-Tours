import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, isCrmOnly } from "@/lib/auth";
import { crmFetch } from "@/lib/crm";
import { settle } from "@/lib/crm-admin";
import type { Commissions } from "@/lib/crm-types";
import { CommissionTotalsRow, DueCard, PayoutsCard, UpcomingCard } from "@/components/admin/crm/apporteur/commission-parts";
import { CrmUnavailable } from "@/components/admin/crm/site-inbox-notice";
import { PageHeader } from "@/components/admin/page-header";

/** What an apporteur earns: their own figures only. The direction has the "Apporteurs" page. */
export default async function MyCommissionsPage() {
  if (!isCrmOnly(await getServerSession(authOptions))) redirect("/admin/crm/apporteurs");
  const { data: c } = await settle(crmFetch<Commissions>("/commissions"));

  return (
    <div className="space-y-4">
      <PageHeader title="Mes commissions" />
      {!c ? <CrmUnavailable kept="Vos commissions n'ont pas changé." /> : (
        <>
          <CommissionTotalsRow t={c} mine />
          <DueCard lines={c.due} title="À recevoir" empty={c.payouts.length ? "Tout vous a été versé." : "Rien à recevoir pour le moment."} />
          <UpcomingCard lines={c.upcoming} target="À recevoir" />
          <PayoutsCard payouts={c.payouts} />
          <p className="text-sm text-muted-foreground">
            Une question sur un montant ?{" "}
            <a href="mailto:contact@globaleexploretours.com?subject=Mes%20commissions" className="inline-flex items-center font-medium text-foreground underline underline-offset-4 max-lg:min-h-11">Écrire à l&apos;agence</a>
          </p>
        </>
      )}
    </div>
  );
}
