import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { PageHeader } from "@/components/admin/page-header";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { NewContactForm } from "./new-contact-form";

export default async function NewProspectPage() {
  const session = await getServerSession(authOptions);
  const isAdmin = ["direction", "tech_admin"].includes((session?.user as { crmRole?: string }).crmRole ?? "");

  return (
    <div className="space-y-6">
      <AdminBreadcrumb items={[{ label: "CRM", href: "/admin/crm" }, { label: "Prospects & clients", href: "/admin/crm/prospects" }, { label: "Nouveau" }]} />
      <PageHeader title="Nouveau prospect" description="Saisie rapide : moins de 30 secondes" />
      <NewContactForm isAdmin={isAdmin} />
    </div>
  );
}
