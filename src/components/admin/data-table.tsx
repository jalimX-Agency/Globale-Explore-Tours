"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Input } from "@/components/admin/ui/input";
import { Button } from "@/components/admin/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/admin/ui/table";
import { cn } from "@/lib/utils";
import { Search, ChevronRight, ChevronLeft, X, Inbox } from "lucide-react";
import { activeFilters, FilterChips, FilterSheet, InlineFilters, type ListFilter, type ListSort, type ListToggle } from "./list-filters";
import { useListParams } from "./list-params";
import { RowThumbnail } from "./row-thumbnail";
import { SelectAll, SelectionBar, SelectRow, useSelection } from "./crm/selection";

const DEFAULT_PAGE_SIZE = 10;

export type ListCard = {
  /** Leave undefined for a list without pictures; an empty string shows the placeholder. */
  image?: string;
  title: string;
  /** One quiet line under the title: the two or three facts that tell rows apart. */
  meta?: React.ReactNode;
};

// The full list is still fetched and searched client-side (a few hundred rows at most), but only one
// page's worth is ever rendered, so the table stays cheap to paint and scroll.
// Page, search and filters live in the URL (see list-params.ts). `data` arrives already filtered by the
// owner of `filters`, who reads the same URL.
export function DataTable<T extends { id: string }>({
  data,
  columns,
  card,
  cardAction,
  noun,
  searchPlaceholder = "Rechercher...",
  getSearchText,
  rowHref,
  onRowClick,
  filters = [],
  toggles = [],
  sort,
  pageSizeOptions,
  bulk,
  feminine,
  onNoMatch,
  none = "Rien ici pour l'instant.",
  selectable,
  noSearch,
}: {
  data: T[];
  columns: { header: string; cell: (row: T) => React.ReactNode; className?: string }[];
  /** The row on a phone, where a table would not fit. */
  card: (row: T) => ListCard;
  /** Replaces the chevron of the phone card (a row menu). */
  cardAction?: (row: T) => React.ReactNode;
  /** What the rows are: ["voyage", "voyages"]. */
  noun: [one: string, many: string];
  searchPlaceholder?: string;
  getSearchText: (row: T) => string;
  /** Navigates to a URL — mutually exclusive with `onRowClick`. */
  rowHref?: (row: T) => string;
  /** Runs a callback instead of navigating (e.g. opening an edit dialog in place). */
  onRowClick?: (row: T) => void;
  filters?: ListFilter[];
  toggles?: ListToggle[];
  sort?: ListSort;
  /** Enables a "N / page" selector. Omit to keep the fixed 10-per-page default. */
  pageSizeOptions?: number[];
  /** Buttons for the ticked rows. Without it the rows have no box. */
  bulk?: (chosen: T[], clear: () => void) => React.ReactNode;
  /** The noun is feminine: "3 sélectionnées". */
  feminine?: boolean;
  /** Offered beside "Tout afficher" when nothing matches what was typed. */
  onNoMatch?: (query: string) => React.ReactNode;
  /** What an empty list says when nothing narrows it. */
  none?: string;
  /** The rows `bulk` may act on. All of them when omitted. */
  selectable?: (row: T) => boolean;
  /** A list always short enough to read at a glance. */
  noSearch?: boolean;
}) {
  const clickable = rowHref ?? onRowClick;
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const { params, set } = useListParams();

  // The search box keeps its own copy: the URL follows a moment later, which would make typing jumpy.
  const [query, setQuery] = useState(params.get("q") ?? "");
  useEffect(() => {
    // The address changed for another reason (menu link, Back): show what it says now.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQuery(new URLSearchParams(window.location.search).get("q") ?? "");
  }, [params]);

  const sizes = pageSizeOptions ?? [DEFAULT_PAGE_SIZE];
  const pageSize = sizes.find((n) => String(n) === params.get("size")) ?? sizes[0];

  const filtered = useMemo(() => {
    const q = fold(query.trim());
    return q ? data.filter((row) => fold(getSearchText(row)).includes(q)) : data;
  }, [data, query, getSearchText]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  // A page past the end (rows deleted, old link) shows the last one.
  const page = Math.min(Math.max(1, Math.floor(Number(params.get("page"))) || 1), totalPages);
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  // Ticks survive a change of page or of search, but only rows of the current result are acted on.
  const tickable = selectable ? filtered.filter(selectable) : filtered;
  const selection = useSelection(tickable);
  const onPage = selection.page(selectable ? paged.filter(selectable) : paged);
  const pageLabel = totalPages > 1 ? "Sélectionner cette page" : "Tout sélectionner";

  const active = activeFilters({ filters, toggles, params });
  const hasFilters = filters.length > 0 || toggles.length > 0;
  const narrowed = !!query.trim() || active.length > 0;
  const count = `${filtered.length} ${noun[filtered.length > 1 ? 1 : 0]}`;

  // Once the page is ticked, the next step is the rest of the result. A phone shows it beside the box, where the bar has no room.
  const everything = (className: string) =>
    onPage.all && !selection.all && (
      <Button type="button" size="sm" variant="ghost" className={className} onClick={() => selection.toggleAll(true)} aria-label={`Sélectionner ${feminine ? "toutes les" : "tous les"} ${tickable.length} ${noun[1]}`}>
        {feminine ? "Toutes" : "Tous"} ({tickable.length})
      </Button>
    );

  const change = (patch: Record<string, string | null>) => set({ page: null, ...patch });
  const search = (q: string) => {
    setQuery(q);
    change({ q });
  };
  const clearFilters = () => change(Object.fromEntries(active.map((f) => [f.key, null])));
  const clearAll = () => {
    setQuery("");
    change({ q: null, ...Object.fromEntries(active.map((f) => [f.key, null])) });
  };

  function goTo(p: number) {
    set({ page: p > 1 ? String(p) : null });
    // The buttons are under the rows: bring the first row of the new page back into view.
    if ((root.current?.getBoundingClientRect().top ?? 0) < 0) root.current?.scrollIntoView({ block: "start" });
  }

  return (
    <div ref={root} data-tour="liste" className="scroll-mt-20 space-y-3">
      <div className={cn("flex flex-wrap items-center gap-2 md:gap-3", noSearch && "hidden")}>
        <div className="relative min-w-0 flex-1 md:max-w-xs md:min-w-56">
          <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder={searchPlaceholder}
            className={cn("pl-8 max-md:h-11 max-md:text-base", query && "pr-9 max-md:pr-11")}
            aria-label={searchPlaceholder}
          />
          {query && (
            <button
              type="button"
              onClick={() => search("")}
              aria-label="Effacer la recherche"
              className="absolute top-1/2 right-0 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-md:size-11"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
        {hasFilters && (
          <FilterSheet
            filters={filters}
            toggles={toggles}
            sort={sort}
            params={params}
            onChange={change}
            onClear={clearFilters}
            result={filtered.length ? `Voir ${count}` : "Aucun résultat"}
          />
        )}
        {(hasFilters || sort) && <InlineFilters filters={filters} toggles={toggles} sort={sort} params={params} onChange={change} />}
      </div>

      {narrowed && filtered.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <FilterChips filters={filters} toggles={toggles} params={params} onChange={change} />
          <span role="status" className="text-[13px] text-muted-foreground tabular-nums">{count}</span>
          {active.length > 0 && (
            <Button type="button" variant="link" size="sm" className="hidden md:inline-flex" onClick={clearFilters}>Effacer les filtres</Button>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-line bg-card px-4 py-14 text-center text-muted-foreground">
          <Inbox className="size-6" aria-hidden />
          <p role="status" className="text-sm">{narrowed ? "Aucun résultat avec ces critères." : none}</p>
          {narrowed && (
            <Button type="button" variant="outline" className="max-md:h-11" onClick={clearAll}>Tout afficher</Button>
          )}
          {query.trim() && onNoMatch?.(query.trim())}
        </div>
      ) : (
        <>
          {bulk && (
            <div className="flex items-center justify-between md:hidden">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 pr-3 pl-[13px] text-sm">
                <SelectAll selection={onPage} label={pageLabel} />
                <span aria-hidden>{pageLabel}</span>
              </label>
              {everything("h-11")}
            </div>
          )}
          <ul className="space-y-2 md:hidden">
            {paged.map((row) => {
              const c = card(row);
              const body = (
                <>
                  {c.image !== undefined && <RowThumbnail src={c.image} alt="" />}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[15px] leading-snug font-medium">{c.title}</span>
                    {c.meta && <span className="mt-0.5 block text-[13px] text-muted-foreground">{c.meta}</span>}
                  </span>
                  {clickable && !cardAction && <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                </>
              );
              return (
                <li key={row.id} className={cn("flex items-center rounded-xl border border-line bg-card", bulk && selection.has(row.id) && "border-line-strong bg-sunken")}>
                  {bulk && <div className="flex w-7 shrink-0 pl-3">{(!selectable || selectable(row)) && <SelectRow selection={selection} id={row.id} name={c.title} />}</div>}
                  {rowHref ? (
                    <Link href={rowHref(row)} className={CARD}>{body}</Link>
                  ) : onRowClick ? (
                    <button type="button" data-row={row.id} onClick={() => onRowClick(row)} className={CARD}>{body}</button>
                  ) : (
                    <div className={CARD}>{body}</div>
                  )}
                  {cardAction && <div className="shrink-0 pr-2">{cardAction(row)}</div>}
                </li>
              );
            })}
          </ul>

          <div className="relative hidden overflow-x-auto rounded-xl border border-line bg-card md:block">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {bulk && (
                    <TableHead className="h-10 w-10 border-b border-line pl-4">
                      <SelectAll selection={onPage} label={pageLabel} />
                    </TableHead>
                  )}
                  {columns.map((col) => (
                    <TableHead key={col.header} className="eyebrow h-10 border-b border-line">
                      {col.header}
                    </TableHead>
                  ))}
                  {clickable && (
                    <TableHead className="h-10 w-10 border-b border-line">
                      <span className="sr-only">Ouvrir</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.map((row) => (
                  <TableRow
                    key={row.id}
                    className={cn(clickable && "cursor-pointer", bulk && selection.has(row.id) && "bg-sunken")}
                    onClick={rowHref ? () => router.push(rowHref(row)) : onRowClick ? () => onRowClick(row) : undefined}
                  >
                    {bulk && (
                      // A near miss around the box must not open the row.
                      <TableCell className="w-10 cursor-default pl-4" onClick={(e) => e.stopPropagation()}>
                        {(!selectable || selectable(row)) && <SelectRow selection={selection} id={row.id} name={card(row).title} />}
                      </TableCell>
                    )}
                    {columns.map((col) => (
                      <TableCell key={col.header} className={col.className}>
                        {col.cell(row)}
                      </TableCell>
                    ))}
                    {clickable && (
                      <TableCell className="pr-2 text-right" onClick={(e) => e.stopPropagation()}>
                        {/* The keyboard way in: the row's onClick is mouse-only. */}
                        {rowHref ? (
                          <Link href={rowHref(row)} aria-label={`Ouvrir ${card(row).title}`} className={OPEN}>
                            <ChevronRight className="size-4" aria-hidden />
                          </Link>
                        ) : (
                          <button type="button" data-row={row.id} onClick={() => onRowClick?.(row)} aria-label={`Ouvrir ${card(row).title}`} className={OPEN}>
                            <ChevronRight className="size-4" aria-hidden />
                          </button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <p className="text-xs text-muted-foreground tabular-nums">
                {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} sur {filtered.length}
              </p>
              {sizes.length > 1 && filtered.length > sizes[0] && (
                <Select
                  value={String(pageSize)}
                  onValueChange={(v) => v && change({ size: Number(v) === sizes[0] ? null : v })}
                  items={Object.fromEntries(sizes.map((n) => [String(n), `${n} / page`]))}
                >
                  <SelectTrigger className="h-7 w-auto gap-1 text-xs max-md:h-10" size="sm" aria-label="Lignes par page">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sizes.map((n) => (
                      <SelectItem key={n} value={String(n)}>{n} / page</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            {totalPages > 1 && (
              <nav aria-label="Pages" className="flex items-center gap-2 max-md:w-full max-md:justify-between">
                <Button type="button" variant="outline" size="sm" className="max-md:h-11" disabled={page <= 1} onClick={() => goTo(page - 1)}>
                  <ChevronLeft className="size-3.5" aria-hidden />
                  Précédent
                </Button>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {page} / {totalPages}
                </span>
                <Button type="button" variant="outline" size="sm" className="max-md:h-11" disabled={page >= totalPages} onClick={() => goTo(page + 1)}>
                  Suivant
                  <ChevronRight className="size-3.5" aria-hidden />
                </Button>
              </nav>
            )}
          </div>

          {bulk && (
            <SelectionBar selection={selection} feminine={feminine}>
              {everything("max-md:hidden")}
              {bulk(selection.chosen, selection.clear)}
            </SelectionBar>
          )}
        </>
      )}
    </div>
  );
}

/** "seville" finds "Séville". */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const CARD = cn(
  "flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-left active:bg-sunken",
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
);

const OPEN =
  "ml-auto inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-sunken hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
