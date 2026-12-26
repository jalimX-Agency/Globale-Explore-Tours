import { crmRaw, CrmApiError } from "@/lib/crm";

/** One part of a file on its way to the CRM. Vercel takes 4.5 MB at most per request, so files travel in parts. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string; uid: string; part: string }> }) {
  const { id, uid, part } = await params;
  if (!/^\d+$/.test(id) || !/^[0-9a-f-]{36}$/.test(uid) || !/^\d{1,2}$/.test(part)) return Response.json({ error: "Fichier refusé." }, { status: 404 });
  try {
    await crmRaw(`/trip-files/${id}/uploads/${uid}/${part}`, { method: "POST", raw: await request.arrayBuffer() });
    return new Response(null, { status: 204 });
  } catch (e) {
    if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e;
    // 422: this file will never pass. Anything else can be tried again.
    const status = e instanceof CrmApiError ? e.status : 502;
    return Response.json({ error: status === 422 || status === 503 ? e.message : "L'envoi a échoué." }, { status });
  }
}
