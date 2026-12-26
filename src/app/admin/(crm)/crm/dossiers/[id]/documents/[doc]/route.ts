import { crmRaw, CrmApiError } from "@/lib/crm";

/** A document of a trip, streamed from the CRM, which decides who may read it and logs who opens a passport. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; doc: string }> }) {
  const { id, doc } = await params;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(doc)) return new Response("Document introuvable.", { status: 404 });
  try {
    const file = await crmRaw(`/trip-files/${id}/documents/${doc}/file`);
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
