import { ROLES, type CrmRole, type Security } from "@/lib/account";
import { crmFetch } from "@/lib/crm";
import { teamMailbox } from "@/lib/client-email";
import { loadNotices } from "@/lib/crm-admin";
import { EmailChoicesForm } from "@/components/admin/notices/email-choices";
import { SecurityPanels } from "@/components/admin/account/security-panels";
import { PageHeader } from "@/components/admin/page-header";
import { Panel } from "@/components/admin/ds/panel";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ secours?: string }> }) {
  const [me, security, notices, { secours }] = await Promise.all([
    crmFetch<{ name: string; email: string; role: CrmRole }>("/me"),
    crmFetch<Security>("/me/security"),
    loadNotices(),
    searchParams,
  ]);

  return (
    <div className="max-w-xl space-y-4">
      <PageHeader title="Mon profil" />
      <Panel title="Compte">
        <dl className="divide-y divide-line text-sm">
          {[["Nom", me.name], ["Email", me.email], ["Rôle", ROLES[me.role].label]].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="min-w-0 truncate font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <SecurityPanels {...security} usedCode={secours === "1"} />
      {notices && (
        <div id="emails" className="scroll-mt-20">
          <Panel title="Ce que je reçois par email">
            <EmailChoicesForm initial={notices.choices} mailbox={teamMailbox(me.email)} admin={me.role !== "apporteur"} />
          </Panel>
        </div>
      )}
    </div>
  );
}
