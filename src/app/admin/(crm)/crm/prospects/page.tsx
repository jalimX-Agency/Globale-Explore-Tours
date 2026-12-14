import Link from "next/link";
import { crmFetch } from "@/lib/crm";
import { frDate, type ContactRow, type Paginated } from "@/lib/crm-types";
import { PageHeader } from "@/components/admin/page-header";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { buttonVariants } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Card } from "@/components/admin/ui/card";
import { Badge } from "@/components/admin/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/admin/ui/table";

const STATE_LABEL = { contact: "Contact", prospect: "Prospect", client: "Client" } as const;

export default async function ProspectsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { q, page } = await searchParams;
  const res = await crmFetch<Paginated<ContactRow>>("/contacts", { query: { q, page: page ? Number(page) : undefined } });
  const current = res.meta.page;
  const href = (p: number) => `/admin/crm/prospects?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <div className="space-y-6">
      <AdminBreadcrumb items={[{ label: "CRM", href: "/admin/crm" }, { label: "Prospects & clients" }]} />
      <PageHeader
        title="Prospects & clients"
        description={`${res.meta.total} fiche${res.meta.total > 1 ? "s" : ""}`}
        action={
          <Link href="/admin/crm/prospects/new" className={buttonVariants()}>
            Nouveau prospect
          </Link>
        }
      />

      <form className="flex max-w-md gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Nom, email, téléphone, pays…" aria-label="Rechercher une fiche" />
        <button type="submit" className={buttonVariants({ variant: "outline" })}>Rechercher</button>
      </form>

      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Contact</TableHead>
              <TableHead>Pays</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead>Prochaine relance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {res.data.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">Aucune fiche.</TableCell>
              </TableRow>
            )}
            {res.data.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <Link href={`/admin/crm/prospects/${c.id}`} className="font-medium hover:underline">
                    {[c.first_name, c.last_name].filter(Boolean).join(" ")}
                  </Link>
                  <div className="text-xs text-muted-foreground">{c.email ?? c.phone}</div>
                </TableCell>
                <TableCell>{c.country ?? "—"}</TableCell>
                <TableCell>
                  <Badge variant={c.state === "client" ? "default" : "secondary"}>{STATE_LABEL[c.state]}</Badge>
                </TableCell>
                <TableCell className={c.state === "prospect" && !c.next_follow_up_at ? "font-medium text-red-700" : ""}>
                  {c.state === "prospect" ? (c.next_follow_up_at ? frDate(c.next_follow_up_at) : "⚠ À planifier") : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {res.meta.last_page > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label="Pagination">
          {current > 1 ? <Link href={href(current - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>Précédent</Link> : <span />}
          <span className="text-muted-foreground">Page {current} sur {res.meta.last_page}</span>
          {current < res.meta.last_page ? <Link href={href(current + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>Suivant</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
