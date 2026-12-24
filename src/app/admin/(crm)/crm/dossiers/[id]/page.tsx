import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { crmFetch, CrmApiError } from "@/lib/crm";
import type { TripDetail } from "@/lib/crm-types";
import { quoteSender } from "@/lib/quote-email";
import { TripPage } from "@/components/admin/crm/trip/trip-page";

export default async function DossierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();

  let trip: TripDetail;
  try {
    trip = await crmFetch<TripDetail>(`/trip-files/${id}`);
  } catch (e) {
    if (e instanceof CrmApiError && (e.status === 403 || e.status === 404)) notFound();
    throw e;
  }
  const session = await getServerSession(authOptions);
  return <TripPage key={trip.id} initial={trip} signature={quoteSender(session?.user?.email).signature} />;
}
