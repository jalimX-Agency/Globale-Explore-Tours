import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { crmFetch, CrmApiError } from "@/lib/crm";
import type { TripDetail } from "@/lib/crm-types";
import { AnonymousTrip } from "@/components/admin/crm/trip/anonymous-trip";
import { TripPage } from "@/components/admin/crm/trip/trip-page";

export default async function DossierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const session = await getServerSession(authOptions);
  const isAdmin = ["direction", "tech_admin"].includes((session?.user as { crmRole?: string })?.crmRole ?? "");

  let trip: TripDetail;
  try {
    trip = await crmFetch<TripDetail>(`/trip-files/${id}`);
  } catch (e) {
    if (e instanceof CrmApiError && (e.status === 403 || e.status === 404)) notFound();
    throw e;
  }
  if (trip.contact.anonymized) return <AnonymousTrip trip={trip} />;
  return <TripPage key={trip.id} initial={trip} admin={isAdmin} />;
}
