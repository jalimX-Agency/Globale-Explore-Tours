import { crmFetch } from "@/lib/crm";
import { redirectApporteurs, settle } from "@/lib/crm-admin";
import type { SavedImport } from "@/lib/import/types";
import { CrmUnavailable } from "@/components/admin/crm/site-inbox-notice";
import { Importer } from "@/components/admin/crm/import/importer";
import { PageHeader } from "@/components/admin/page-header";

export default async function ImporterPage() {
  await redirectApporteurs();
  const { data: list } = await settle(crmFetch<{ data: SavedImport[] }>("/imports"));
  if (list) return <Importer past={list.data} />;
  return (
    <div className="space-y-4">
      <PageHeader title="Importer un fichier" />
      <CrmUnavailable kept="Rien n'a été importé." />
    </div>
  );
}
