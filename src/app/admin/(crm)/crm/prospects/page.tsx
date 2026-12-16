import { crmFetch } from "@/lib/crm";
import type { ContactList as ContactListData } from "@/lib/crm-types";
import { ContactList } from "@/components/admin/crm/contact-list";

export default async function ProspectsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; filter?: string }> }) {
  const { q, page, filter } = await searchParams;
  const res = await crmFetch<ContactListData>("/contacts", { query: { q, filter, page: page ? Number(page) : undefined } });
  return <ContactList res={res} q={q} filter={filter} />;
}
