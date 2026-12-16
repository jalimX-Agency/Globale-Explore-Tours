import { NextAuthOptions, type Session } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
type CrmRole = "direction" | "tech_admin" | "apporteur";

/** Calls the Laravel login, the only place accounts and passwords are checked. */
async function crmLogin(email: string, password: string) {
  const base = process.env.CRM_API_URL;
  if (!base) return null;
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { token: string; user: { id: number; name: string; email: string; role: CrmRole } };
    return data;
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
      credentials: { email: {}, password: {} },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const crm = await crmLogin(credentials.email.trim(), credentials.password);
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
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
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
  pages: { signIn: "/admin/login" },
  secret: process.env.NEXTAUTH_SECRET,
};

export function isCrmOnly(session: Session | null): boolean {
  return (session?.user as { role?: string } | undefined)?.role === "crm";
}

export function hasCrmAccess(session: Session | null): boolean {
  return !!(session?.user as { crmRole?: string } | undefined)?.crmRole;
}
