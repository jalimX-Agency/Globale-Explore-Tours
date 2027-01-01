import type { NextRequest, NextResponse } from "next/server";
import { decode, encode } from "next-auth/jwt";

/** A session ends after 8 hours without opening anything. */
export const SESSION_SECONDS = 8 * 60 * 60;

const RENEW_AFTER = 5 * 60; // the CRM renews its own token at the same pace
const NAMES = ["__Secure-next-auth.session-token", "next-auth.session-token"];

/** NextAuth cannot rewrite its cookie while a page renders, so the session would end 8 hours after the login, in the middle of the work. */
export async function renewSession(request: NextRequest, response: NextResponse): Promise<NextResponse> {
  const secret = process.env.NEXTAUTH_SECRET;
  const name = NAMES.find((n) => request.cookies.has(n));
  if (!secret || !name) return response;
  try {
    const token = await decode({ token: request.cookies.get(name)!.value, secret });
    const age = Date.now() / 1000 - Number(token?.iat ?? 0);
    if (!token?.crmToken || age < RENEW_AFTER) return response;
    response.cookies.set(name, await encode({ token, secret, maxAge: SESSION_SECONDS }), {
      httpOnly: true, sameSite: "lax", path: "/", secure: name.startsWith("__Secure-"), maxAge: SESSION_SECONDS,
    });
  } catch {
    // Expired or unreadable: the page itself sends to the login.
  }
  return response;
}
