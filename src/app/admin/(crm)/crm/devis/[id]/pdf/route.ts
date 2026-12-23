import { crmFetch, crmFile, CrmApiError } from "@/lib/crm";
import type { QuoteDetail } from "@/lib/crm-types";

/** The quote's PDF. The CRM decides who may read it, from the token in the visitor's own session. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return new Response("Devis introuvable.", { status: 404 });
  try {
    const [quote, pdf] = await Promise.all([crmFetch<QuoteDetail>(`/quotes/${id}`), crmFile(`/quotes/${id}/pdf`)]);
    return new Response(pdf, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="${quote.filename}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    const missing = e.status === 403 || e.status === 404; // another person's quote looks like none
    return new Response(missing ? "Devis introuvable." : "Le PDF n'a pas pu être préparé. Réessayez.", { status: missing ? 404 : 502 });
  }
}
