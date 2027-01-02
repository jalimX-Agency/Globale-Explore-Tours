import Link from "next/link";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { crmFetch } from "@/lib/crm";
import { daysUntil, frDate, type QuoteList, type QuoteRow } from "@/lib/crm-types";
import { OnlyFrom } from "@/components/admin/crm/apporteur/brought-by";
import { PageHeader } from "@/components/admin/page-header";
import { buttonVariants } from "@/components/admin/ui/button";
import { NewQuoteButton } from "@/components/admin/crm/quote/new-quote";
import { QuoteTable } from "@/components/admin/crm/quote/quote-list";
import { cn } from "@/lib/utils";

const FILTERS = [
  ["tous", "Tous"], ["brouillon", "Brouillons"], ["relance", "À relancer"], ["envoye", "Envoyés"], ["accepte", "Acceptés"], ["expire", "Expirés"],
] as const;

const listHref = (filter: string, page = 1, apporteur?: number) => {
  const q = new URLSearchParams({ ...(filter !== "tous" ? { filter } : {}), ...(page > 1 ? { page: String(page) } : {}), ...(apporteur ? { apporteur: String(apporteur) } : {}) });
  return `/admin/crm/devis${q.size ? `?${q}` : ""}`;
};

function detail(q: QuoteRow): string {
  if (q.status === "expire") return `expiré depuis le ${frDate(q.valid_until)}`;
  if (q.status === "accepte") return `accepté le ${frDate(q.closed_at)}`;
  if (q.status === "refuse") return `refusé le ${frDate(q.closed_at)}`;
  if (q.status === "brouillon" || !q.sent_at) return "pas encore envoyé";
  const ago = -daysUntil(q.sent_at);
  if (q.to_follow_up && ago > 0) return `envoyé il y a ${ago} jour${ago > 1 ? "s" : ""}`;
  return `jusqu'au ${frDate(q.valid_until)}`;
}

export default async function DevisListPage({ searchParams }: { searchParams: Promise<{ filter?: string; page?: string; apporteur?: string }> }) {
  const { filter: asked = "tous", page: wanted, apporteur } = await searchParams;
  const filter = FILTERS.some(([key]) => key === asked) ? asked : "tous";
  const [session, { data: rows, meta }] = await Promise.all([
    getServerSession(authOptions),
    crmFetch<QuoteList>("/quotes", { query: { filter, apporteur, page: wanted ? Number(wanted) || 1 : undefined } }),
  ]);
  const isAdmin = ["direction", "tech_admin"].includes((session?.user as { crmRole?: string })?.crmRole ?? "");

  return (
    <div className="space-y-4">
      <PageHeader title="Devis" action={<NewQuoteButton className="max-sm:w-full" />} />

      <nav data-tour="filtres" aria-label="Filtrer les devis" className="flex flex-wrap gap-1.5">
        {FILTERS.map(([key, label]) => {
          const active = filter === key;
          const count = meta.counts[key] ?? 0;
          return (
            <Link
              key={key}
              href={listHref(key, 1, meta.apporteur?.id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-8 items-center gap-2 rounded-full border border-line px-3 text-[13px] whitespace-nowrap transition-colors max-lg:h-11",
                active ? "border-foreground bg-foreground font-medium text-background" : "bg-card text-muted-foreground hover:bg-sunken hover:text-foreground",
              )}
            >
              {label}
              <span className={cn("text-xs tabular-nums", key === "relance" && count > 0 && !active && "font-semibold text-destructive")}>{count}</span>
            </Link>
          );
        })}
      </nav>

      <OnlyFrom person={meta.apporteur} clearHref={listHref(filter)} />

      {rows.length === 0 ? (
        <div data-tour="liste" className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center">
          <p className="font-medium">{filter === "tous" ? "Aucun devis pour l'instant." : "Aucun devis ici."}</p>
          {filter === "tous" ? (
            <p className="mt-1 text-sm text-muted-foreground">« Nouveau devis » vous demande le client, puis ouvre le devis.</p>
          ) : (
            <Link href={listHref("tous", 1, meta.apporteur?.id)} className={cn(buttonVariants({ variant: "outline" }), "mt-4 max-lg:h-11")}>Voir tous les devis</Link>
          )}
        </div>
      ) : (
        <QuoteTable key={`${filter}|${apporteur ?? ""}|${meta.page}`} rows={rows.map((q) => ({ ...q, detail: detail(q) }))} isAdmin={isAdmin} />
      )}

      {meta.last_page > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label="Pagination">
          <span className="text-muted-foreground tabular-nums">{meta.total} devis · page {meta.page} sur {meta.last_page}</span>
          <span className="flex gap-2">
            {meta.page > 1 && <Link href={listHref(filter, meta.page - 1, meta.apporteur?.id)} className={buttonVariants({ variant: "outline", size: "sm" })}>Précédent</Link>}
            {meta.page < meta.last_page && <Link href={listHref(filter, meta.page + 1, meta.apporteur?.id)} className={buttonVariants({ variant: "outline", size: "sm" })}>Suivant</Link>}
          </span>
        </nav>
      )}
    </div>
  );
}
