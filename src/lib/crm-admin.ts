// Server-only: the guard and the loading shared by the two website inboxes.
import type { TourState } from "./tours";
import { redirect, unstable_rethrow } from "next/navigation";
import { getServerSession, type Session } from "next-auth";
import { authOptions, hasCrmAccess, isCrmOnly } from "@/lib/auth";
import { ROLES, type CrmRole } from "@/lib/account";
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

/** The guided visits this person has seen. Without an answer none opens by itself. */
export function loadTours(): Promise<TourState | null> {
  return crmFetch<TourState>("/tours").catch(() => null);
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

/** The technical administrator, the only one who runs backups. */
export const canBackUp = (session: Session | null) => (session?.user as { crmRole?: CrmRole } | undefined)?.crmRole === "tech_admin";

/** Who the person is, under their address in the menu. */
export const roleLabel = (session: Session) => ROLES[(session.user as { crmRole?: CrmRole }).crmRole!]?.label ?? "Administrateur";
