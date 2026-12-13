import { NextAuthOptions, type Session } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { db } from "@/lib/db";
import bcrypt from "bcryptjs";

type CrmRole = "direction" | "tech_admin" | "apporteur";

/** Calls the Laravel CRM login. Best effort: a CRM outage must never lock site admins out. */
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
 * Login is shared between two account stores: the website console (Prisma `User`) and the CRM
 * (Laravel). Someone may have either or both; the same email + password unlocks both.
 *  - role "admin": website console access (existing behaviour, unchanged).
 *  - role "crm":   CRM only (apporteurs) — locked out of every site-admin page and action.
 * The Laravel API token stays in the encrypted JWT cookie and is never sent to the browser.
 */
export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: { email: {}, password: {} },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        let site: { id: string; email: string; name: string; role: string } | null = null;
        const user = await db.user.findUnique({ where: { email: credentials.email } });
        if (user && (await bcrypt.compare(credentials.password, user.password))) {
          site = { id: user.id, email: user.email, name: user.name, role: user.role };
        }

        const crm = await crmLogin(credentials.email, credentials.password);
        if (!site && !crm) return null;

        return {
          id: site?.id ?? `crm-${crm!.user.id}`,
          email: site?.email ?? crm!.user.email,
          name: site?.name ?? crm!.user.name,
          role: site ? site.role : "crm",
          crmToken: crm?.token,
          crmRole: crm?.user.role,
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
