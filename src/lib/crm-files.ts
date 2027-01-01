// Server-only: private files on their way to and from the CRM, which decides who may send and read them.
import { crmRaw, CrmApiError } from "@/lib/crm";

/** One part of a file on its way to the CRM. Vercel takes 4.5 MB at most per request, so files travel in parts. */
export async function passPart(request: Request, owner: string, { id, uid, part }: { id: string; uid: string; part: string }): Promise<Response> {
  if (!/^\d+$/.test(id) || !/^[0-9a-f-]{36}$/.test(uid) || !/^\d{1,2}$/.test(part)) return Response.json({ error: "Fichier refusé." }, { status: 404 });
  try {
    await crmRaw(`/${owner}/${id}/uploads/${uid}/${part}`, { method: "POST", raw: await request.arrayBuffer() });
    return new Response(null, { status: 204 });
  } catch (e) {
    if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e;
    // 422: this file will never pass. Anything else can be tried again.
    const status = e instanceof CrmApiError ? e.status : 502;
    return Response.json({ error: status === 422 || status === 503 ? e.message : "L'envoi a échoué." }, { status });
  }
}

/** A document, streamed from the CRM, which logs who opens a passport. */
export async function passFile(request: Request, owner: string, { id, doc }: { id: string; doc: string }): Promise<Response> {
  if (!/^\d+$/.test(id) || !/^\d+$/.test(doc)) return new Response("Document introuvable.", { status: 404 });
  try {
    const file = await crmRaw(`/${owner}/${id}/documents/${doc}/file`);
    const how = new URL(request.url).searchParams.has("telecharger") ? "attachment" : "inline";
    return new Response(file.body, {
      headers: {
        "content-type": file.headers.get("content-type") ?? "application/octet-stream",
        "content-disposition": `${how}; filename*=UTF-8''${file.headers.get("x-filename") ?? "document"}`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (e) {
    if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e;
    const missing = e instanceof CrmApiError && (e.status === 403 || e.status === 404); // another person's document looks like none
    return new Response(missing ? "Document introuvable." : "Le fichier n'a pas pu être ouvert. Réessayez.", { status: missing ? 404 : 502 });
  }
}
