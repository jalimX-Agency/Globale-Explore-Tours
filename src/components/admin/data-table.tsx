"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Input } from "@/components/admin/ui/input";
import { Button } from "@/components/admin/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/admin/ui/table";
import { Search, ChevronRight, ChevronLeft, X, Inbox } from "lucide-react";

const DEFAULT_PAGE_SIZE = 10;

// The full (already-filtered-by-the-server) list is still fetched and searched client-side —
// data scale here is small enough for that (~111 destinations, ~150 tours) — but only one
// page's worth is ever rendered into the DOM at a time, so the table itself stays cheap to
// paint and scroll regardless of how many rows come in.
export function DataTable<T>({
  data,
  columns,
  searchPlaceholder = "Rechercher...",
  getSearchText,
  rowHref,
  onRowClick,
  toolbarExtra,
  pageSizeOptions,
}: {
  data: T[];
  columns: { header: string; cell: (row: T) => React.ReactNode; className?: string }[];
  searchPlaceholder?: string;
  getSearchText: (row: T) => string;
  /** Navigates to a URL — mutually exclusive with `onRowClick`. */
  rowHref?: (row: T) => string;
  /** Runs a callback instead of navigating (e.g. opening an edit dialog in place). */
  onRowClick?: (row: T) => void;
  /** Extra controls (filter/sort selects) rendered next to the search box. */
  toolbarExtra?: React.ReactNode;
  /** Enables a "N / page" selector. Omit to keep the fixed 10-per-page default. */
  pageSizeOptions?: number[];
}) {
  const clickable = rowHref ?? onRowClick;
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [rawPage, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(pageSizeOptions?.[0] ?? DEFAULT_PAGE_SIZE);

  const filtered = useMemo(() => {
    if (!query.trim()) return data;
    const q = query.trim().toLowerCase();
    return data.filter((row) => getSearchText(row).toLowerCase().includes(q));
  }, [data, query, getSearchText]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  // Searching (or the underlying data shrinking) can leave stored `page` past the new last
  // page — clamp it here during render rather than syncing it back with an effect, so there's
  // never a frame with an out-of-range page and dead-looking pagination controls.
  const page = Math.min(rawPage, totalPages);

  const paged = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize]
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-56 max-w-xs flex-1">
          <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={searchPlaceholder}
            className="pl-8"
            aria-label={searchPlaceholder}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setPage(1);
              }}
              aria-label="Effacer la recherche"
              className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
        {toolbarExtra}
        {query && (
          <span className="text-xs text-muted-foreground">
            {filtered.length} résultat{filtered.length > 1 ? "s" : ""}
          </span>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {columns.map((col) => (
                <TableHead
                  key={col.header}
                  className="eyebrow h-10 border-b border-line"
                >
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
            {filtered.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columns.length + (clickable ? 1 : 0)} className="py-14 text-center">
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <Inbox className="size-6" aria-hidden />
                    <span className="text-sm">Aucun résultat.</span>
                    {query && (
                      <Button type="button" variant="outline" size="sm" onClick={() => setQuery("")}>
                        Effacer la recherche
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            )}
            {paged.map((row, i) => (
              <TableRow
                key={i}
                className={cnRow(clickable)}
                onClick={rowHref ? () => router.push(rowHref(row)) : onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((col) => (
                  <TableCell key={col.header} className={col.className}>
                    {col.cell(row)}
                  </TableCell>
                ))}
                {clickable && (
                  <TableCell className="pr-2 text-right" onClick={(e) => e.stopPropagation()}>
                    {/* The keyboard way in: the row's onClick is mouse-only. */}
                    {rowHref ? (
                      <Link href={rowHref(row)} aria-label={`Ouvrir ${getSearchText(row)}`} className={OPEN}>
                        <ChevronRight className="size-4" aria-hidden />
                      </Link>
                    ) : (
                      <button type="button" onClick={() => onRowClick?.(row)} aria-label={`Ouvrir ${getSearchText(row)}`} className={OPEN}>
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

      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <p className="text-xs text-muted-foreground tabular-nums">
              {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} sur {filtered.length}
            </p>
            {pageSizeOptions && pageSizeOptions.length > 1 && (
              <Select
                value={String(pageSize)}
                onValueChange={(v) => {
                  if (!v) return;
                  setPageSize(Number(v));
                  setPage(1);
                }}
                items={Object.fromEntries(pageSizeOptions.map((n) => [String(n), `${n} / page`]))}
              >
                <SelectTrigger className="h-7 w-auto gap-1 text-xs" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {pageSizeOptions.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n} / page
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="size-3.5" />
              Précédent
            </Button>
            <span className="text-xs text-muted-foreground">
              {page} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Suivant
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

const OPEN =
  "ml-auto inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-sunken hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

function cnRow(clickable: unknown) {
  return clickable ? "cursor-pointer" : undefined;
}
