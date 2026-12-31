import { getServerSession } from "next-auth";
import { authOptions, hasCrmAccess } from "@/lib/auth";
import type { SiteTrip } from "@/lib/product";
import { getTours } from "@/lib/siteData";

/** Whole days away: "8 jours" is 8, "7 nuits" is 8 too. Hours and anything else are not a stay to count. */
function days(duration: string): number | null {
  const [, n, unit] = /^(\d+) (jour|nuit)s?$/i.exec(duration.trim()) ?? [];
  return n ? Number(n) + (unit.toLowerCase() === "nuit" ? 1 : 0) : null;
}

/** The trips the website sells, for the quotes. Through the site's shared cache, like the destinations: Neon is only woken after a trip really changed. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || !hasCrmAccess(session)) return new Response(null, { status: 401 });
  try {
    const trips: SiteTrip[] = (await getTours()).map((t) => ({
      id: t.id,
      name: t.name.trim(),
      destination: t.destination.name.trim(),
      duration: t.duration,
      days: days(t.duration),
      price_cents: t.price > 0 && t.currency === "EUR" ? Math.round(t.price * 100) : null,
    }));
    return Response.json(trips.sort((a, b) => a.name.localeCompare(b.name, "fr")), { headers: { "cache-control": "private, max-age=300" } });
  } catch (e) {
    console.error("CRM site trips:", e);
    return new Response(null, { status: 503 });
  }
}
