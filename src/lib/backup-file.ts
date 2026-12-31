// Server-only.
import { crmRaw, CrmApiError } from "@/lib/crm";

/** A file made by the CRM for the technical administrator, streamed as it comes. */
export async function passCrmFile(path: string) {
  try {
    const file = await crmRaw(path);
    return new Response(file.body, {
      headers: {
        "content-type": file.headers.get("content-type") ?? "application/octet-stream",
        "content-disposition": file.headers.get("content-disposition") ?? "attachment",
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e;
    const missing = e instanceof CrmApiError && (e.status === 403 || e.status === 404);
    return new Response(missing ? "Fichier introuvable." : "Le fichier n'a pas pu être préparé. Réessayez.", { status: missing ? 404 : 502 });
  }
}
