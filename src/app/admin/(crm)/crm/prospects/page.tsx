import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { crmFetch } from "@/lib/crm";
import { followUpLabel, type ContactList as ContactListData } from "@/lib/crm-types";
import { ContactList } from "@/components/admin/crm/contact-list";
import { pick } from "@/components/admin/crm/filter/filters";

export default async function ProspectsPage({ searchParams }: { searchParams: Promise<Partial<Record<string, string>>> }) {
  const params = await searchParams;
  const { q, page, filter: asked, apporteur, vue } = params;
  const filters = pick(params);
  // The page opens on the people to call; a search looks everywhere.
  const filter = asked || (q || Object.keys(filters).length ? "tous" : "a_relancer");
  const [res, session] = await Promise.all([
    crmFetch<ContactListData>("/contacts", { query: { q, filter, apporteur, ...filters, page: page ? Number(page) : undefined } }),
    getServerSession(authOptions),
  ]);
  const isAdmin = ["direction", "tech_admin"].includes((session?.user as { crmRole?: string })?.crmRole ?? "");
  // Dates are worded here, on the server, so the list reads the same before and after it loads.
  const rows = res.data.map((c) => ({ ...c, follow: c.next_follow_up_at ? followUpLabel(c.next_follow_up_at) : null }));

  return <ContactList key={`${filter}|${apporteur ?? ""}|${q ?? ""}|${JSON.stringify(filters)}|${res.meta.page}`} rows={rows} meta={res.meta} q={q} filter={filter} filters={filters} opened={Number(vue) || undefined} isAdmin={isAdmin} />;
}
