import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { settle } from "@/lib/crm-admin";
import type { Product, QuoteDetail } from "@/lib/crm-types";
import { clientSender } from "@/lib/client-email";
import { QuoteEditor } from "@/components/admin/crm/quote/quote-editor";
import { QuoteReader } from "@/components/admin/crm/quote/quote-reader";

export default async function DevisPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ voyage?: string }> }) {
  const [{ id }, { voyage }] = await Promise.all([params, searchParams]);
  if (!/^\d+$/.test(id)) notFound();

  let quote: QuoteDetail;
  try {
    quote = await crmFetch<QuoteDetail>(`/quotes/${id}`);
  } catch (e) {
    if (e instanceof CrmApiError && (e.status === 403 || e.status === 404)) notFound();
    throw e;
  }
  if (quote.status !== "brouillon" || !quote.request.open) {
    return (
      <>
        {voyage && <p role="status" className="mb-4 rounded-lg bg-sunken px-3 py-2.5 text-sm">Ce client a déjà reçu un devis pour cette destination. Préparez une nouvelle version pour y ajouter le voyage.</p>}
        <QuoteReader key={quote.id} quote={quote} />
      </>
    );
  }

  const [session, { data: products }] = await Promise.all([getServerSession(authOptions), settle(crmFetch<{ data: Product[] }>("/products"))]);
  const canDelete = ["direction", "tech_admin"].includes((session?.user as { crmRole?: string })?.crmRole ?? "");
  return <QuoteEditor key={quote.id} quote={quote} signature={clientSender(session?.user?.email).signatures[quote.contact.language ?? "fr"]} canDelete={canDelete} admin={canDelete} products={products?.data ?? null} trip={voyage} />;
}
