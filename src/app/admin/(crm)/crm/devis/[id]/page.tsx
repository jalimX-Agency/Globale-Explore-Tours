import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { crmFetch, CrmApiError } from "@/lib/crm";
import type { QuoteDetail } from "@/lib/crm-types";
import { clientSender } from "@/lib/client-email";
import { QuoteEditor } from "@/components/admin/crm/quote/quote-editor";
import { QuoteReader } from "@/components/admin/crm/quote/quote-reader";

export default async function DevisPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();

  let quote: QuoteDetail;
  try {
    quote = await crmFetch<QuoteDetail>(`/quotes/${id}`);
  } catch (e) {
    if (e instanceof CrmApiError && (e.status === 403 || e.status === 404)) notFound();
    throw e;
  }
  if (quote.status !== "brouillon" || !quote.request.open) return <QuoteReader key={quote.id} quote={quote} />;

  const session = await getServerSession(authOptions);
  const canDelete = ["direction", "tech_admin"].includes((session?.user as { crmRole?: string })?.crmRole ?? "");
  return <QuoteEditor key={quote.id} quote={quote} signature={clientSender(session?.user?.email).signatures[quote.contact.language ?? "fr"]} canDelete={canDelete} />;
}
