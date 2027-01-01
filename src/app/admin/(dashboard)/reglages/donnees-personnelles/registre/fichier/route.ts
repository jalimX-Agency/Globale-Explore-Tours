import { crmFile, CrmApiError } from "@/lib/crm";

/** The register as a PDF, to hand over. The CRM checks who asks. */
export async function GET() {
  try {
    return new Response(await crmFile("/personal-data/register/pdf"), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename*=UTF-8''registre-donnees-personnelles-${new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" })}.pdf`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e;
    const refused = e instanceof CrmApiError && e.status === 403;
    return new Response(refused ? "Page introuvable." : "Le registre n'a pas pu être préparé. Réessayez.", { status: refused ? 404 : 502 });
  }
}
