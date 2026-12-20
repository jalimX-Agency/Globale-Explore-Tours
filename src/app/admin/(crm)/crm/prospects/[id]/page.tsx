import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { crmFetch, CrmApiError } from "@/lib/crm";
import type { ContactDetail } from "@/lib/crm-types";
import { ContactRecord } from "@/components/admin/crm/contact-record";

export default async function ProspectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  const { id } = await params;
  const { erreur } = await searchParams;
  if (!/^\d+$/.test(id)) notFound();

  let c: ContactDetail;
  try {
    c = await crmFetch<ContactDetail>(`/contacts/${id}`);
  } catch (e) {
    // 403 (fiche d'un autre apporteur) et 404 se présentent de la même façon : on ne révèle pas l'existence.
    if (e instanceof CrmApiError && (e.status === 403 || e.status === 404)) notFound();
    throw e;
  }
  const session = await getServerSession(authOptions);
  const isAdmin = ["direction", "tech_admin"].includes((session?.user as { crmRole?: string })?.crmRole ?? "");
  return <ContactRecord c={c} erreur={erreur} isAdmin={isAdmin} />;
}
