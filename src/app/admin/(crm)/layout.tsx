import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getServerSession } from "next-auth";
import { authOptions, hasCrmAccess, isCrmOnly } from "@/lib/auth";
import { teamMailbox } from "@/lib/client-email";
import { inboxCounts, loadNotices } from "@/lib/crm-admin";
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
        notices={loadNotices()}
        mailbox={teamMailbox(session.user?.email)}
        inbox={isCrmOnly(session) ? undefined : inboxCounts()} // not awaited: the page never waits for the badges
        roleLabel={ROLE_LABELS[crmRole] ?? "CRM"}
      >
        {/* On a phone: 16px fields (below that iOS zooms in) and buttons big enough for a thumb. */}
        <div className="max-lg:[&_:is(input,select,textarea)]:text-base max-lg:[&_:is(input:not([type=checkbox],[type=radio]),select)]:min-h-10 max-lg:[&_[data-slot=button]]:min-h-10 max-lg:[&_[data-slot=button]]:min-w-10">
          {children}
        </div>
      </AdminShell>
      <Toaster richColors position="top-center" />
    </>
  );
}
