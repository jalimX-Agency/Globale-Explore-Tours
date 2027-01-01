import { NextAuthOptions, type Session } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { deviceName, type CrmRole } from "./account";
import { SESSION_SECONDS } from "./session-cookie";

const api = (path: string) => `${process.env.CRM_API_URL!.replace(/\/$/, "")}/api${path}`;

/** Turns the last ticket of a login (src/app/admin/login/actions.ts) into a session. Passwords and codes never come here. */
async function openSession(ticket: string, device: string) {
  if (!process.env.CRM_API_URL) return null;
  try {
    const res = await fetch(api("/auth/session"), {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ ticket, device }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as { token: string; user: { id: number; name: string; email: string; role: CrmRole } };
  } catch {
    return null;
  }
}

/**
 * The CRM database (Laravel, on Railway) is the only source of truth for accounts. The website's
 * own Prisma `User` table is no longer read.
 *  - role "admin": direction and technical admin — website console and CRM.
 *  - role "crm":   apporteurs — CRM only, locked out of every site-admin page and action.
 * The Laravel API token stays in the encrypted JWT cookie and is never sent to the browser.
 */
export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: { ticket: {} },
      async authorize(credentials, req) {
        if (!credentials?.ticket) return null;

        const crm = await openSession(credentials.ticket, deviceName(req.headers?.["user-agent"]));
        if (!crm) return null;

        return {
          id: String(crm.user.id),
          email: crm.user.email,
          name: crm.user.name,
          role: crm.user.role === "apporteur" ? "crm" : "admin",
          crmToken: crm.token,
          crmRole: crm.user.role,
        };
      },
    }),
  ],
  // Counted from the last page opened: src/proxy.ts renews the cookie, and the CRM its own token.
  session: { strategy: "jwt", maxAge: SESSION_SECONDS },
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        const u = user as { id: string; role?: string; crmToken?: string; crmRole?: CrmRole };
        token.id = u.id;
        token.role = u.role;
        token.crmToken = u.crmToken;
        token.crmRole = u.crmRole;
      }
      // A session opened before the CRM became the only account store has no CRM token: end it.
      if (!token.crmToken) throw new Error("Session expirée, reconnectez-vous.");
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        const u = session.user as typeof session.user & { id?: string; role?: string; crmRole?: string };
        u.id = token.id as string;
        u.role = token.role as string;
        u.crmRole = token.crmRole as string | undefined; // the role is harmless to expose; the token is not
      }
      return session;
    },
  },
  events: {
    // Without this the session would stay in "Appareils connectés" until it expires.
    async signOut({ token }) {
      if (!token?.crmToken || !process.env.CRM_API_URL) return;
      await fetch(api("/auth/logout"), { method: "POST", headers: { accept: "application/json", authorization: `Bearer ${token.crmToken}` }, signal: AbortSignal.timeout(4000) }).catch(() => null);
    },
  },
  pages: { signIn: "/admin/login" },
  secret: process.env.NEXTAUTH_SECRET,
};

export function isCrmOnly(session: Session | null): boolean {
  return (session?.user as { role?: string } | undefined)?.role === "crm";
}

export function hasCrmAccess(session: Session | null): boolean {
  return !!(session?.user as { crmRole?: string } | undefined)?.crmRole;
}
