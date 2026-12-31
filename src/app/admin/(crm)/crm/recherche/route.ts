import { crmFetch, CrmApiError } from "@/lib/crm";
import type { SearchResults, SeenRow } from "@/lib/search";

/** A route and not an action: a new letter cancels the question before it. POST, so that no name or phone is left in the address. */
export async function POST(request: Request) {
  const { q, seen } = (await request.json().catch(() => ({}))) as { q?: unknown; seen?: unknown };
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);
  try {
    return Response.json(await crmFetch<SearchResults | { seen: SeenRow[] }>("/search", { query: { q: text(q, 100), seen: text(seen, 200) } }), { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e; // the way to the login page
    return new Response(null, { status: 502 });
  }
}
