import Link from "next/link";
import { getServerSession } from "next-auth";
import { Search, X } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { crmFetch, CrmApiError } from "@/lib/crm";
import type { Departure, Person, TripList } from "@/lib/crm-types";
import { OnlyFrom } from "@/components/admin/crm/apporteur/brought-by";
import { PageHeader } from "@/components/admin/page-header";
import { buttonVariants } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { NewTripButton } from "@/components/admin/crm/trip/new-trip";
import { Departures } from "@/components/admin/crm/trip/departures";
import { RememberList, TripTable } from "@/components/admin/crm/trip/trip-list";
import { cn } from "@/lib/utils";

const FILTERS = [["encours", "En cours"], ["traiter", "À traiter"], ["termine", "Terminés"], ["annule", "Annulés"], ["tous", "Tous"]] as const;

const EMPTY: Record<string, [string, string]> = {
  encours: ["Aucun dossier en cours.", "Un dossier se crée tout seul quand un client accepte son devis."],
  traiter: ["Rien à traiter.", "Les acomptes, soldes et voyageurs en attente apparaissent ici."],
  termine: ["Aucun voyage terminé.", "Un voyage passe ici le lendemain du retour."],
  annule: ["Aucun voyage annulé.", ""],
  tous: ["Aucun dossier pour l'instant.", "Un dossier se crée tout seul quand un client accepte son devis."],
};

const listHref = (filter: string, q?: string, page = 1, apporteur?: number) => {
  const s = new URLSearchParams({ ...(apporteur ? { apporteur: String(apporteur) } : {}), ...(filter !== "encours" || (q && apporteur) ? { filter } : {}), ...(q ? { q } : {}), ...(page > 1 ? { page: String(page) } : {}) });
  return `/admin/crm/dossiers${s.size ? `?${s}` : ""}`;
};

/** The website and the CRM deploy separately: for a few minutes an older CRM may not know this page yet. */
async function load<T>(path: string, query?: Record<string, string | number | undefined>): Promise<T | null> {
  try {
    return await crmFetch<T>(path, { query });
  } catch (e) {
    if (e instanceof CrmApiError && e.status === 404) return null;
    throw e;
  }
}

/** The same files, as a list to work through or by departure. */
function Views({ departures }: { departures?: boolean }) {
  return (
    <nav data-tour="vues" aria-label="Affichage des dossiers" className="flex w-fit rounded-lg border border-line bg-sunken p-0.5 max-sm:w-full">
      {([["/admin/crm/dossiers", "Dossiers", !departures], ["/admin/crm/dossiers?vue=departs", "Départs", !!departures]] as const).map(([href, label, on]) => (
        <Link key={href} href={href} aria-current={on ? "page" : undefined}
          className={cn("grid h-8 place-items-center rounded-md px-4 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:h-10 max-sm:flex-1", on ? "bg-card font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

const Updating = () => <p className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center text-sm">Le CRM se met à jour. Rechargez cette page dans quelques minutes.</p>;

async function DeparturesView() {
  const list = await load<{ data: Departure[]; people: Person[] }>("/departures");
  return (
    <div className="space-y-4">
      <RememberList />
      <PageHeader title="Dossiers de voyage" action={<NewTripButton className="max-sm:w-full" />} />
      {list ? <Departures rows={list.data} people={list.people} switcher={<Views departures />} /> : <><Views departures /><Updating /></>}
    </div>
  );
}

export default async function DossiersPage({ searchParams }: { searchParams: Promise<{ filter?: string; q?: string; page?: string; apporteur?: string; vue?: string }> }) {
  const { vue, filter: asked, q: typed, page: wanted, apporteur } = await searchParams;
  if (vue === "departs") return <DeparturesView />;
  const q = typed?.trim() || undefined;
  // A search looks everywhere, unless a filter is chosen on top of it.
  const filter = FILTERS.some(([key]) => key === asked) ? asked! : q ? "tous" : "encours";
  const [session, list] = await Promise.all([
    getServerSession(authOptions),
    load<TripList>("/trip-files", { filter, q, apporteur, page: wanted ? Number(wanted) || 1 : undefined }),
  ]);
  if (!list) {
    return (
      <div className="space-y-4">
        <PageHeader title="Dossiers de voyage" />
        <Updating />
      </div>
    );
  }
  const { data: rows, meta } = list;
  const isAdmin = ["direction", "tech_admin"].includes((session?.user as { crmRole?: string })?.crmRole ?? "");
  const [emptyTitle, emptyText] = q ? ["Aucun dossier ne correspond.", "Essayez un autre nom, une destination ou une référence."] : EMPTY[filter];
  // With a search, "En cours" has to be said: it is no longer what the page opens on.
  const href = (key: string, page?: number) => (q && key === "encours" && !meta.apporteur ? `/admin/crm/dossiers?${new URLSearchParams({ filter: key, q, ...(page && page > 1 ? { page: String(page) } : {}) })}` : listHref(key, q, page, meta.apporteur?.id));

  return (
    <div className="space-y-4">
      <RememberList />
      <PageHeader title="Dossiers de voyage" action={<NewTripButton className="max-sm:w-full" />} />
      <Views />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav data-tour="filtres" aria-label="Filtrer les dossiers" className="flex flex-wrap gap-1.5">
          {FILTERS.map(([key, label]) => {
            const active = filter === key;
            const n = meta.counts[key] ?? 0;
            return (
              <Link
                key={key}
                href={href(key)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center gap-2 rounded-full border border-line px-3 text-[13px] whitespace-nowrap transition-colors max-lg:h-11",
                  active ? "border-foreground bg-foreground font-medium text-background" : "bg-card text-muted-foreground hover:bg-sunken hover:text-foreground",
                )}
              >
                {label}
                <span className={cn("text-xs tabular-nums", key === "traiter" && n > 0 && !active && "font-semibold text-destructive")}>{n}</span>
              </Link>
            );
          })}
        </nav>
        <form className="relative w-full sm:w-80" role="search">
          {meta.apporteur && <input type="hidden" name="apporteur" value={meta.apporteur.id} />}
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          <Input key={q ?? ""} name="q" defaultValue={q} maxLength={100} placeholder="Client, voyageur, destination, référence" aria-label="Chercher un dossier (Entrée pour valider)" enterKeyHint="search" className="px-9 max-lg:h-11 max-lg:text-base" />
          {q && (
            <Link href="/admin/crm/dossiers" aria-label="Effacer la recherche" className="absolute top-1/2 right-1 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-sunken hover:text-foreground max-lg:size-10">
              <X className="size-3.5" aria-hidden />
            </Link>
          )}
        </form>
      </div>

      <OnlyFrom person={meta.apporteur} clearHref={listHref(filter, q)} />

      {rows.length === 0 ? (
        <div data-tour="liste" className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center">
          <p className="font-medium">{emptyTitle}</p>
          {emptyText && <p className="mt-1 text-sm text-muted-foreground">{emptyText}</p>}
          {(q || (filter !== "encours" && filter !== "tous")) && (
            <Link href="/admin/crm/dossiers" className={cn(buttonVariants({ variant: "outline" }), "mt-4 max-lg:h-11")}>Voir les dossiers en cours</Link>
          )}
        </div>
      ) : (
        <TripTable key={`${filter}|${apporteur ?? ""}|${q ?? ""}|${meta.page}`} rows={rows} people={meta.people} isAdmin={isAdmin} />
      )}

      {meta.last_page > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label="Pagination">
          <span className="text-muted-foreground tabular-nums">{meta.total} dossiers · page {meta.page} sur {meta.last_page}</span>
          <span className="flex gap-2">
            {meta.page > 1 && <Link href={href(filter, meta.page - 1)} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "max-lg:h-11")}>Précédent</Link>}
            {meta.page < meta.last_page && <Link href={href(filter, meta.page + 1)} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "max-lg:h-11")}>Suivant</Link>}
          </span>
        </nav>
      )}
    </div>
  );
}
