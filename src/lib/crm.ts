import { cache } from "react";
import { cookies, headers } from "next/headers";
import { decode } from "next-auth/jwt";
import { redirect } from "next/navigation";
import { passAlerts } from "./crm-alerts";

// Server-only helper (never import from a "use client" file): it reads the Laravel API token from
// the encrypted NextAuth cookie and calls the CRM. The browser never sees the token or the CRM URL.

export class CrmApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: Record<string, unknown>,
  ) {
    super(message);
  }
}

// cache(): a page that makes several CRM calls decodes the encrypted cookie once per request, not once per call.
const getCrmToken = cache(async (): Promise<string | null> => {
  const jar = await cookies();
  const raw =
    jar.get("__Secure-next-auth.session-token")?.value ?? jar.get("next-auth.session-token")?.value;
  if (!raw) return null;
  const jwt = await decode({ token: raw, secret: process.env.NEXTAUTH_SECRET! });
  return (jwt?.crmToken as string | undefined) ?? null;
});

/** True when the CRM no longer accepts this session. A CRM that does not answer is not a refusal: the website console keeps working. */
export const accessEnded = cache(async (): Promise<boolean> => {
  const base = process.env.CRM_API_URL;
  const token = await getCrmToken();
  if (!base || !token) return false;
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/api/me`, {
      headers: { accept: "application/json", authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    return res.status === 401 || res.status === 403;
  } catch {
    return false;
  }
});

/** Who is asking, for the CRM's journal: without it every line would carry this server's own address. The key proves it comes from here. */
export async function visitorHeaders(): Promise<Record<string, string>> {
  const key = process.env.CRM_INTAKE_KEY;
  const sent = await headers();
  const ip = sent.get("x-forwarded-for")?.split(",")[0].trim() || sent.get("x-real-ip");
  return key && ip ? { "x-visitor-ip": ip, "x-intake-key": key } : {};
}

type CrmInit = { method?: string; body?: unknown; /** Bytes sent as they are, instead of `body`. */ raw?: ArrayBuffer; query?: Record<string, string | number | undefined> };

/** The answer as it came, once signed in and successful: every failure is a CrmApiError. */
export async function crmRaw(path: string, init: CrmInit = {}): Promise<Response> {
  const base = process.env.CRM_API_URL;
  if (!base) throw new CrmApiError(503, "CRM_API_URL n'est pas configuré.");
  const token = await getCrmToken();
  if (!token) redirect("/admin");

  const url = new URL(`${base.replace(/\/$/, "")}/api${path}`);
  for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));

  const res = await fetch(url, {
    method: init.method ?? "GET",
    headers: {
      accept: "application/json",
      authorization: `Bearer ${token}`,
      ...(await visitorHeaders()),
      ...(init.raw ? { "content-type": "application/octet-stream" } : init.body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: init.raw ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
    cache: "no-store", // CRM data is private and live: never cached, never shared between users
  });

  passAlerts(res);
  if (res.status === 401) redirect("/admin/login"); // 8 h without any use
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new CrmApiError(res.status, (data as { message?: string }).message ?? `Erreur CRM (${res.status})`, data);
  }
  return res;
}

export async function crmFetch<T>(path: string, init: CrmInit = {}): Promise<T> {
  const res = await crmRaw(path, init);
  return (res.status === 204 ? undefined : await res.json().catch(() => ({}))) as T;
}

/** A document kept by the CRM, such as a quote's PDF. */
export async function crmFile(path: string, query?: CrmInit["query"]): Promise<ArrayBuffer> {
  return (await crmRaw(path, { query })).arrayBuffer();
}
