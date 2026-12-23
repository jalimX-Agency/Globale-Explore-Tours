import Link from "next/link";
import { crmFetch } from "@/lib/crm";
import { daysUntil, euros, frDate, type QuoteList, type QuoteRow } from "@/lib/crm-types";
import { PageHeader } from "@/components/admin/page-header";
import { Chip } from "@/components/admin/ds/chip";
import { buttonVariants } from "@/components/admin/ui/button";
import { NewQuoteButton } from "@/components/admin/crm/quote/new-quote";
import { QuoteChip } from "@/components/admin/crm/quote/quote-parts";
import { cn } from "@/lib/utils";

const FILTERS = [
  ["tous", "Tous"], ["brouillon", "Brouillons"], ["relance", "À relancer"], ["envoye", "Envoyés"], ["accepte", "Acceptés"], ["expire", "Expirés"],
] as const;

const listHref = (filter: string, page = 1) => {
  const q = new URLSearchParams({ ...(filter !== "tous" ? { filter } : {}), ...(page > 1 ? { page: String(page) } : {}) });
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

const GRID = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 @3xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_12rem_7rem_8rem]";

export default async function DevisListPage({ searchParams }: { searchParams: Promise<{ filter?: string; page?: string }> }) {
  const { filter: asked = "tous", page: wanted } = await searchParams;
  const filter = FILTERS.some(([key]) => key === asked) ? asked : "tous";
  const { data: rows, meta } = await crmFetch<QuoteList>("/quotes", { query: { filter, page: wanted ? Number(wanted) || 1 : undefined } });

  return (
    <div className="space-y-4">
      <PageHeader title="Devis" action={<NewQuoteButton className="max-sm:w-full" />} />

      <nav aria-label="Filtrer les devis" className="flex flex-wrap gap-1.5">
        {FILTERS.map(([key, label]) => {
          const active = filter === key;
          const count = meta.counts[key] ?? 0;
          return (
            <Link
              key={key}
              href={listHref(key)}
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

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center">
          <p className="font-medium">{filter === "tous" ? "Aucun devis pour l'instant." : "Aucun devis ici."}</p>
          {filter === "tous" ? (
            <p className="mt-1 text-sm text-muted-foreground">« Nouveau devis » vous demande le client, puis ouvre le devis.</p>
          ) : (
            <Link href={listHref("tous")} className={cn(buttonVariants({ variant: "outline" }), "mt-4 max-lg:h-11")}>Voir tous les devis</Link>
          )}
        </div>
      ) : (
        <div className="@container overflow-hidden rounded-xl border border-line bg-card">
          <div aria-hidden className={cn(GRID, "hidden bg-sunken py-2.5 @3xl:grid")}>
            <span className="eyebrow">Client</span>
            <span className="eyebrow">Destination</span>
            <span className="eyebrow">Référence</span>
            <span className="eyebrow">Statut</span>
            <span className="eyebrow text-right">Montant</span>
          </div>
          <ul className="divide-y divide-line @3xl:border-t @3xl:border-line">
            {rows.map((q) => (
              <li key={q.id} className={cn(GRID, "relative py-3 hover:bg-sunken/60")}>
                <Link href={`/admin/crm/devis/${q.id}`} className="truncate font-medium after:absolute after:inset-0">{q.contact_name}</Link>
                <span className="col-start-1 truncate text-sm max-@3xl:text-[13px] max-@3xl:text-muted-foreground @3xl:col-start-auto">{q.destination ?? "Destination à préciser"}</span>
                <span className="col-start-1 min-w-0 text-[13px] tabular-nums @3xl:col-start-auto">
                  {q.reference}{q.version > 1 ? ` · V${q.version}` : ""}
                  <span className="block text-xs text-muted-foreground">{detail(q)}</span>
                </span>
                <span className="col-start-2 row-start-2 justify-self-end @3xl:col-start-auto @3xl:row-auto @3xl:justify-self-start">
                  {q.to_follow_up ? <Chip tone="warn">À relancer</Chip> : <QuoteChip status={q.status} />}
                </span>
                <span className="col-start-2 row-start-1 text-right font-semibold tabular-nums @3xl:col-start-auto @3xl:row-auto">
                  {q.status === "brouillon" && q.total_cents === 0 ? <span className="text-sm font-normal text-muted-foreground">Prix à saisir</span> : euros(q.total_cents)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {meta.last_page > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label="Pagination">
          <span className="text-muted-foreground tabular-nums">{meta.total} devis · page {meta.page} sur {meta.last_page}</span>
          <span className="flex gap-2">
            {meta.page > 1 && <Link href={listHref(filter, meta.page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>Précédent</Link>}
            {meta.page < meta.last_page && <Link href={listHref(filter, meta.page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>Suivant</Link>}
          </span>
        </nav>
      )}
    </div>
  );
}
