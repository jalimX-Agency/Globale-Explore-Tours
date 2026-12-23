import { getServerSession } from "next-auth";
import { authOptions, hasCrmAccess } from "@/lib/auth";
import { getDestinations } from "@/lib/siteData";

/**
 * The site's destinations, by name, for the CRM's destination fields. Read through the shared cache:
 * Neon is only woken after a destination really changed. A route and not a server action, which
 * would hold back the form's own save while it waits.
 */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || !hasCrmAccess(session)) return new Response(null, { status: 401 });
  try {
    const names = (await getDestinations()).map((d) => d.name.trim()).filter(Boolean);
    return Response.json([...new Set(names)].sort((a, b) => a.localeCompare(b, "fr")), {
      headers: { "cache-control": "private, max-age=300" },
    });
  } catch (e) {
    console.error("CRM destinations:", e);
    return new Response(null, { status: 503 });
  }
}
