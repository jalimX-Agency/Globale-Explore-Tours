import { getServerSession } from "next-auth";
import { authOptions, isCrmOnly } from "@/lib/auth";
import { crmFetch } from "@/lib/crm";
import { settle } from "@/lib/crm-admin";
import type { Product } from "@/lib/crm-types";
import { ProductTable } from "@/components/admin/crm/product/product-table";
import { CrmUnavailable } from "@/components/admin/crm/site-inbox-notice";
import { PageHeader } from "@/components/admin/page-header";

export default async function ProduitsPage() {
  const [session, { data: list }] = await Promise.all([getServerSession(authOptions), settle(crmFetch<{ data: Product[] }>("/products"))]);
  if (list) return <ProductTable products={list.data} admin={!isCrmOnly(session)} />;
  return (
    <div className="space-y-4">
      <PageHeader title="Produits" />
      <CrmUnavailable kept="Rien n'a changé dans vos prestations." />
    </div>
  );
}
