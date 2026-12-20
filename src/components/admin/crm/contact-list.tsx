"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import { Plus, Search, Trash2, X } from "lucide-react";
import { STATE_LABEL, type ContactList as ContactListData, type ContactRow } from "@/lib/crm-types";
import { PageHeader } from "@/components/admin/page-header";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/admin/ui/dropdown-menu";
import { Input } from "@/components/admin/ui/input";
import { Avatar } from "@/components/admin/ds/avatar";
import { Chip } from "@/components/admin/ds/chip";
import { Reach } from "@/components/admin/ds/reach";
import { cn } from "@/lib/utils";
import { DeleteDialog, useBulk } from "./delete-contacts";

type Row = ContactRow & { follow: { text: string; tone: "problem" | "warn" | "neutral" } | null };

const TABS = [
  { key: "a_relancer", label: "À relancer" },
  { key: "tous", label: "Tous", count: "all" },
  { key: "prospects", label: "Prospects" },
  { key: "clients", label: "Clients" },
  { key: "sans_relance", label: "Sans relance" },
  { key: "archives", label: "Archivés", adminOnly: true },
] as const;

const listHref = (params: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)]));
  return `/admin/crm/prospects${q.size ? `?${q}` : ""}`;
};

const fullName = (c: ContactRow) => [c.first_name, c.last_name].filter(Boolean).join(" ");

function FollowUp({ row }: { row: Row }) {
  if (row.stage === null) return <span className="text-muted-foreground">—</span>;
  if (!row.follow) return <Chip tone="problem">À planifier</Chip>;
  return row.follow.tone === "neutral" ? <span className="text-sm tabular-nums">{row.follow.text}</span> : <Chip tone={row.follow.tone}>{row.follow.text}</Chip>;
}

const EMPTY: Record<string, [string, string]> = {
  a_relancer: ["Personne à relancer aujourd'hui.", "Les relances prévues plus tard sont dans « Prospects »."],
  archives: ["Aucune fiche archivée.", "Une fiche supprimée sans « définitivement » arrive ici."],
};

// One grid for the header and every row: stacked in a narrow space, columns when there is room.
const GRID = "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2.5 @2xl:grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_7.5rem_7rem]";

export function ContactList({ rows, meta, q, filter, isAdmin }: {
  rows: Row[]; meta: ContactListData["meta"]; q?: string; filter: string; isAdmin: boolean;
}) {
  const [selected, setSelected] = useState<number[]>([]);
  const [confirming, setConfirming] = useState<number[] | null>(null);
  const { run, pending } = useBulk(() => setSelected([]));
  const { page, last_page, total, counts } = meta;
  const archived = filter === "archives";
  const ids = rows.map((r) => r.id);
  // Only what is on screen can be acted on (a row may have left the list since it was ticked).
  const chosen = rows.filter((r) => selected.includes(r.id));
  const all = rows.length > 0 && chosen.length === rows.length;
  const group = (r: Row) => (filter === "a_relancer" ? (r.follow?.tone === "problem" ? "En retard" : "Aujourd'hui") : null);
  const [emptyTitle, emptyText] = q
    ? ["Aucune fiche ne correspond.", "Essayez un autre nom ou numéro."]
    : (EMPTY[filter] ?? ["Aucune fiche ici.", "Ajoutez un prospect, ou changez de filtre."]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Prospects & clients"
        action={
          <Link href="/admin/crm/prospects/new" className={buttonVariants({ variant: "accent" })}>
            <Plus className="size-4" aria-hidden />
            Nouveau prospect
          </Link>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filtrer les fiches" className="flex flex-wrap gap-1.5">
          {TABS.filter((t) => isAdmin || !("adminOnly" in t)).map((t) => {
            const active = filter === t.key;
            const count = counts["count" in t ? t.count : t.key];
            const alert = (t.key === "sans_relance" || t.key === "a_relancer") && count > 0;
            return (
              <Link
                key={t.key}
                href={listHref({ q, filter: t.key })}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center gap-2 rounded-full border border-line px-3 text-[13px] whitespace-nowrap transition-colors",
                  active ? "border-foreground bg-foreground font-medium text-background" : "bg-card text-muted-foreground hover:bg-sunken hover:text-foreground",
                )}
              >
                {t.label}
                <span className={cn("text-xs tabular-nums", alert && !active && "font-semibold text-destructive")}>{count}</span>
              </Link>
            );
          })}
        </nav>

        <form className="flex w-full gap-2 sm:w-auto" role="search">
          <div className="relative flex-1 sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} aria-hidden />
            <Input name="q" defaultValue={q} placeholder="Nom, email, téléphone, pays" aria-label="Rechercher une fiche (Entrée pour valider)" enterKeyHint="search" className="px-9" />
            {q && (
              <Link href={listHref({})} aria-label="Effacer la recherche" className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-sunken hover:text-foreground">
                <X className="size-3.5" aria-hidden />
              </Link>
            )}
          </div>
        </form>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center">
          <p className="font-medium">{emptyTitle}</p>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">{emptyText}</p>
          <Link href={listHref({ filter: "tous" })} className={buttonVariants({ variant: "outline" })}>Voir toutes les fiches</Link>
        </div>
      ) : (
        <div className="@container overflow-hidden rounded-xl border border-line bg-card">
          <div className={cn(GRID, "bg-sunken")}>
            <Checkbox
              checked={all}
              indeterminate={chosen.length > 0 && !all}
              onCheckedChange={(v) => setSelected(v === true ? ids : [])}
              aria-label="Tout sélectionner"
            />
            <span className="eyebrow">Contact</span>
            <span className="eyebrow hidden @2xl:block">Demande</span>
            <span className="eyebrow hidden @2xl:block">Relance</span>
          </div>
          <ul>
            {rows.map((c, i) => {
              const name = fullName(c);
              const ticked = selected.includes(c.id);
              const heading = group(c) && group(c) !== (i > 0 ? group(rows[i - 1]) : null) ? group(c) : null;
              return (
                <Fragment key={c.id}>
                  {heading && <li className={cn("eyebrow border-t border-line bg-sunken/50 px-3 py-1.5", heading === "En retard" && "!text-destructive")}>{heading}</li>}
                  {/* The name link covers the whole row; the checkbox and contact buttons sit above it. */}
                  <li className={cn(GRID, "relative border-t border-line", ticked ? "bg-sunken" : "hover:bg-sunken/60")}>
                    <Checkbox
                      className="z-10"
                      checked={ticked}
                      onCheckedChange={(v) => setSelected((s) => (v === true ? [...s, c.id] : s.filter((id) => id !== c.id)))}
                      aria-label={`Sélectionner ${name}`}
                    />
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={name} className="hidden @md:grid" />
                      <div className="min-w-0">
                        <Link href={`/admin/crm/prospects/${c.id}`} className="font-medium after:absolute after:inset-0">{name}</Link>
                        <div className="truncate text-xs text-muted-foreground">
                          {[c.phone ?? c.email, c.country, c.state === "client" ? STATE_LABEL.client : null].filter(Boolean).join(" · ")}
                        </div>
                        {c.stage && <div className="truncate text-xs @2xl:hidden">{c.destination ?? "Destination à préciser"} · {c.stage_label}</div>}
                      </div>
                    </div>
                    <div className="hidden min-w-0 @2xl:block">
                      {c.stage ? (
                        <>
                          <div className="truncate text-sm">{c.destination ?? "Destination à préciser"}</div>
                          <div className="text-xs text-muted-foreground">{c.stage_label}</div>
                        </>
                      ) : <span className="text-muted-foreground">—</span>}
                    </div>
                    <div className="justify-self-end @2xl:justify-self-start"><FollowUp row={c} /></div>
                    <Reach name={name} phone={c.phone} email={c.email} className="relative z-10 col-start-2 @2xl:col-start-auto @2xl:justify-end" />
                  </li>
                </Fragment>
              );
            })}
          </ul>
        </div>
      )}

      {rows.length > 0 && (
        <nav className="flex items-center justify-between text-sm" aria-label="Pagination">
          <span className="text-muted-foreground tabular-nums">{total} fiche{total > 1 ? "s" : ""}{last_page > 1 ? ` · page ${page} sur ${last_page}` : ""}</span>
          {last_page > 1 && (
            <span className="flex gap-2">
              {page > 1 && <Link href={listHref({ q, filter, page: page - 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>Précédent</Link>}
              {page < last_page && <Link href={listHref({ q, filter, page: page + 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>Suivant</Link>}
            </span>
          )}
        </nav>
      )}

      {chosen.length > 0 && (
        <div role="region" aria-label="Actions sur la sélection" className="sticky bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-2 rounded-xl border border-line-strong bg-popover px-3 py-2 shadow-lg">
          <span className="px-1 text-sm font-medium tabular-nums" aria-live="polite">{chosen.length} sélectionnée{chosen.length > 1 ? "s" : ""}</span>
          {archived ? (
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(chosen.map((c) => c.id), "restore")}>Restaurer</Button>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger disabled={pending} render={<Button size="sm" variant="outline" />}>Reporter la relance</DropdownMenuTrigger>
              <DropdownMenuContent side="top" className="w-44">
                {[[1, "Demain"], [3, "Dans 3 jours"], [7, "Dans 1 semaine"], [30, "Dans 1 mois"]].map(([days, label]) => (
                  <DropdownMenuItem key={days} onClick={() => run(chosen.map((c) => c.id), "follow_up", Number(days))}>{label}</DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {isAdmin && (
            <Button size="sm" variant="destructive" disabled={pending} onClick={() => setConfirming(chosen.map((c) => c.id))}>
              <Trash2 className="size-3.5" aria-hidden />
              Supprimer
            </Button>
          )}
          <Button size="icon-sm" variant="ghost" aria-label="Annuler la sélection" onClick={() => setSelected([])}>
            <X className="size-4" aria-hidden />
          </Button>
        </div>
      )}

      <DeleteDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        names={rows.filter((r) => confirming?.includes(r.id)).map(fullName)}
        archived={archived}
        onConfirm={(action) => confirming && run(confirming, action)}
      />
    </div>
  );
}
