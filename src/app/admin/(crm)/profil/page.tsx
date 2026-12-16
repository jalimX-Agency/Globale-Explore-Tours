import { crmFetch } from "@/lib/crm";
import { PageHeader } from "@/components/admin/page-header";
import { Panel } from "@/components/admin/ds/panel";
import { PasswordForm } from "./password-form";

const ROLE_LABEL: Record<string, string> = { direction: "Direction", tech_admin: "Administrateur technique", apporteur: "Apporteur d'affaires" };

export default async function ProfilePage() {
  const me = await crmFetch<{ name: string; email: string; role: string }>("/me");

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
      <Panel title="Mot de passe">
        <PasswordForm email={me.email} />
      </Panel>
    </div>
  );
}
