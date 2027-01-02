import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getServerSession } from "next-auth";
import { authOptions, hasCrmAccess, isCrmOnly } from "@/lib/auth";
import { teamMailbox } from "@/lib/client-email";
import { accessEnded } from "@/lib/crm";
import { inboxCounts, loadNotices, loadTours, canBackUp, roleLabel } from "@/lib/crm-admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { Toaster } from "@/components/admin/ui/sonner";

// This route group covers every protected /admin page — /admin/login lives outside it
// (sibling of this group, not a child), so it never goes through this check. This is the
// sole gate for these pages (no middleware/proxy involved — Next.js 16.3's Turbopack
// production build was found to leave the proxy matcher unregistered on Vercel, which
// left every /admin/* page briefly served with no auth check at all).
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/admin/login");
  if (isCrmOnly(session)) redirect("/admin/crm"); // apporteurs never see the site console
  if (await accessEnded()) redirect("/admin/login"); // cut or signed out elsewhere
  const cookieStore = await cookies();
  const defaultCollapsed = cookieStore.get("admin-sidebar-collapsed")?.value === "1";

  return (
    <>
      <AdminShell
        userEmail={session.user?.email ?? ""}
        defaultCollapsed={defaultCollapsed}
        canCrm={hasCrmAccess(session)}
        canBackUp={canBackUp(session)}
        roleLabel={roleLabel(session)}
        notices={hasCrmAccess(session) ? loadNotices() : undefined}
        tours={hasCrmAccess(session) ? loadTours() : undefined}
        mailbox={teamMailbox(session.user?.email)}
        inbox={hasCrmAccess(session) ? inboxCounts() : undefined}
      >
        {children}
      </AdminShell>
      <Toaster richColors position="top-center" />
    </>
  );
}
