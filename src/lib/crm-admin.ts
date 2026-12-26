// Server-only: the guard and the loading shared by the two website inboxes.
import { redirect, unstable_rethrow } from "next/navigation";
import { getServerSession, type Session } from "next-auth";
import { authOptions, hasCrmAccess, isCrmOnly } from "@/lib/auth";
import { crmFetch } from "@/lib/crm";
import type { InboxCounts, NoticeList } from "@/lib/crm-types";

export async function assertSiteAdmin() {
  const session = await getServerSession(authOptions);
  if (!session || isCrmOnly(session) || !hasCrmAccess(session)) throw new Error("Unauthorized");
}

export async function redirectApporteurs() {
  if (isCrmOnly(await getServerSession(authOptions))) redirect("/admin/crm");
}

/** The menu badges. A decoration: any failure means no badge, never a broken page. */
export function inboxCounts(): Promise<InboxCounts | null> {
  return crmFetch<InboxCounts>("/inbox-counts").catch(() => null);
}

/** The bell. Same rule: without an answer, it simply shows nothing. */
export function loadNotices(): Promise<NoticeList | null> {
  return crmFetch<NoticeList>("/notifications").catch(() => null);
}

/** A CRM that is down must show as a notice on the page, not as a crash. */
export async function settle<T>(work: Promise<T>): Promise<{ data: T; error?: never } | { data?: never; error: string }> {
  try {
    return { data: await work };
  } catch (e) {
    unstable_rethrow(e); // redirects (expired session) keep working
    console.error("CRM unavailable", e);
    return { error: e instanceof Error ? e.message : "erreur inconnue" };
  }
}

const ROLE_LABELS: Record<string, string> = {
  direction: "Direction",
  tech_admin: "Administrateur technique",
  apporteur: "Apporteur d'affaires",
};

/** Who the person is, under their address in the menu. */
export const roleLabel = (session: Session) => ROLE_LABELS[(session.user as { crmRole?: string }).crmRole ?? ""] ?? "Administrateur";
