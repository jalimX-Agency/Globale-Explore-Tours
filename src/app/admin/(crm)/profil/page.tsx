import { crmFetch } from "@/lib/crm";
import { teamMailbox } from "@/lib/client-email";
import { loadNotices } from "@/lib/crm-admin";
import { EmailChoicesForm } from "@/components/admin/notices/email-choices";
import { PageHeader } from "@/components/admin/page-header";
import { Panel } from "@/components/admin/ds/panel";
import { PasswordForm } from "./password-form";

const ROLE_LABEL: Record<string, string> = { direction: "Direction", tech_admin: "Administrateur technique", apporteur: "Apporteur d'affaires" };

export default async function ProfilePage() {
  const [me, notices] = await Promise.all([crmFetch<{ name: string; email: string; role: string }>("/me"), loadNotices()]);

  return (
    <div className="max-w-xl space-y-4">
      <PageHeader title="Mon profil" />
      <Panel title="Compte">
        <dl className="divide-y divide-line text-sm">
          {[["Nom", me.name], ["Email", me.email], ["Rôle", ROLE_LABEL[me.role] ?? me.role]].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="min-w-0 truncate font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      {notices && (
        <div id="emails" className="scroll-mt-20">
          <Panel title="Ce que je reçois par email">
            <EmailChoicesForm initial={notices.choices} mailbox={teamMailbox(me.email)} admin={me.role !== "apporteur"} />
          </Panel>
        </div>
      )}
      <Panel title="Mot de passe">
        <PasswordForm email={me.email} />
      </Panel>
    </div>
  );
}
