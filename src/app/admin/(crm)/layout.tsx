import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getServerSession } from "next-auth";
import { authOptions, hasCrmAccess, isCrmOnly } from "@/lib/auth";
import { AdminShell } from "@/components/admin/admin-shell";
import { Toaster } from "@/components/admin/ui/sonner";

const ROLE_LABELS: Record<string, string> = {
  direction: "Direction",
  tech_admin: "Administrateur technique",
  apporteur: "Apporteur d'affaires",
};

// Sibling of (dashboard) on purpose: CRM-only accounts (apporteurs) are bounced out of
// (dashboard) by its layout, and this group is the only part of /admin they can enter.
export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/admin/login");
  if (!hasCrmAccess(session)) redirect("/admin"); // site admin without a CRM account
  const cookieStore = await cookies();
  const crmRole = (session.user as { crmRole?: string }).crmRole ?? "";

  return (
    <>
      <AdminShell
        userEmail={session.user?.email ?? ""}
        defaultCollapsed={cookieStore.get("admin-sidebar-collapsed")?.value === "1"}
        canSite={!isCrmOnly(session)}
        canCrm
        roleLabel={ROLE_LABELS[crmRole] ?? "CRM"}
      >
        {children}
      </AdminShell>
      <Toaster richColors position="top-center" />
    </>
  );
}
