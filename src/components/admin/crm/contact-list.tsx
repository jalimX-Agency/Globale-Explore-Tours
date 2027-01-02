"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useRef, useState } from "react";
import { Plus, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import { STATE_LABEL, type ContactList as ContactListData, type ContactRow } from "@/lib/crm-types";
import { PageHeader } from "@/components/admin/page-header";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Avatar } from "@/components/admin/ds/avatar";
import { Chip } from "@/components/admin/ds/chip";
import { Reach } from "@/components/admin/ds/reach";
import { cn } from "@/lib/utils";
import { OnlyFrom } from "./apporteur/brought-by";
import { DeleteDialog, useBulk } from "./delete-contacts";
import { EditFilterDialog, FilterDialog, SaveFilterDialog } from "./filter/filter-dialogs";
import { FILTERS, said, sameQuery, type Filters } from "./filter/filters";
import { PostponeMenu, SelectAll, SelectionBar, SelectRow, useSelection } from "./selection";
import { TagDialog } from "./tag/tag-dialog";
import { Tags } from "./tag/tags";
import { useListParams } from "../list-params";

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

const PILL = "inline-flex h-8 max-w-full items-center gap-2 rounded-full border border-line px-3 text-[13px] whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:h-11";
const PILL_ON = "border-foreground bg-foreground font-medium text-background";
const PILL_OFF = "bg-card text-muted-foreground hover:bg-sunken hover:text-foreground";

// One grid for the header and every row: stacked in a narrow space, columns when there is room.
const GRID = "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2.5 @2xl:grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_7.5rem_7rem]";

export function ContactList({ rows, meta, q, filter, filters, opened, isAdmin }: {
  rows: Row[]; meta: ContactListData["meta"]; q?: string; filter: string; filters: Filters; /** The saved filter this list was opened with. */ opened?: number; isAdmin: boolean;
}) {
  useListParams(); // "Prospects & clients" on a record comes back to this same list
  const router = useRouter();
  const selection = useSelection(rows);
  const [asked, setAsked] = useState<{ what: "filter" | "save" | "edit" | "tag"; n: number } | null>(null);
  const [open, setOpen] = useState(false);
  const back = useRef<HTMLElement | null>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState<Row[] | null>(null);
  const { run, pending } = useBulk(selection.clear);
  const { page, last_page, total, counts, apporteur } = meta;
  // The person whose clients are listed stays chosen from one filter to the next.
  const href = (p: Parameters<typeof listHref>[0]) => listHref({ apporteur: apporteur?.id, ...filters, vue: opened, ...p });
  const none = { destination: undefined, tag: undefined, country: undefined, source: undefined, vue: undefined };
  const saved = meta.saved ?? [];
  const query = { filter, ...filters };
  const active = FILTERS.filter(({ key }) => filters[key]);
  const current = saved.find((s) => s.id === opened && sameQuery(s.query, query)) ?? saved.find((s) => sameQuery(s.query, query));
  const tabName = TABS.find((t) => t.key === filter)?.label;
  const summary = [...(filter === "tous" || !tabName ? [] : [tabName]), ...active.map(({ key }) => said(key, filters[key]!))];
  const ask = (what: NonNullable<typeof asked>["what"]) => {
    back.current = document.activeElement as HTMLElement | null;
    setAsked((a) => ({ what, n: (a?.n ?? 0) + 1 }));
    setOpen(true);
  };
  const close = () => setOpen(false);
  const box = { open, onClose: close, finalFocus: () => (back.current?.isConnected ? back.current : (filterButton.current ?? true)) };
  const archived = filter === "archives";
  const group = (r: Row) => (filter === "a_relancer" ? (r.follow?.tone === "problem" ? "En retard" : "Aujourd'hui") : null);
  const [emptyTitle, emptyText] = active.length
    ? ["Aucune fiche ne correspond.", "Retirez un filtre pour en voir plus."]
    : q
    ? ["Aucune fiche ne correspond.", "Essayez un autre nom ou numéro."]
    : (EMPTY[filter] ?? ["Aucune fiche ici.", "Ajoutez un prospect, ou changez de filtre."]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Prospects & clients"
        action={
          <div className="flex flex-wrap gap-2 max-lg:[&>*]:min-h-11 max-sm:[&>*]:px-3">
            {isAdmin && <Link href="/admin/crm/importer" className={buttonVariants({ variant: "outline" })}>Importer un fichier</Link>}
            <Link href="/admin/crm/prospects/new" className={buttonVariants({ variant: "accent" })}>
              <Plus className="size-4" aria-hidden />
              Nouveau prospect
            </Link>
          </div>
        }
      />

      {saved.length > 0 && (
        <nav aria-label="Mes filtres" className="flex flex-wrap items-center gap-1.5">
          <span className="eyebrow mr-1 max-sm:basis-full">Mes filtres</span>
          {saved.map((s) => {
            const on = s === current;
            return (
              <Link key={s.id} href={on ? href({ ...none, filter: "tous" }) : href({ ...none, ...s.query, vue: s.id })} aria-current={on ? "page" : undefined} title={on ? "Retirer ce filtre" : undefined} className={cn(PILL, on ? PILL_ON : PILL_OFF)}>
                <span className="truncate">{s.name}</span>
                <span className="text-xs tabular-nums">{s.count}</span>
              </Link>
            );
          })}
        </nav>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav data-tour="filtres" aria-label="Filtrer les fiches" className="flex flex-wrap gap-1.5">
          {TABS.filter((t) => isAdmin || !("adminOnly" in t)).map((t) => {
            const active = filter === t.key;
            const count = counts["count" in t ? t.count : t.key];
            const alert = (t.key === "sans_relance" || t.key === "a_relancer") && count > 0;
            return (
              <Link
                key={t.key}
                href={href({ q, filter: t.key })}
                aria-current={active ? "page" : undefined}
                className={cn(PILL, active ? PILL_ON : PILL_OFF)}
              >
                {t.label}
                <span className={cn("text-xs tabular-nums", alert && !active && "font-semibold text-destructive")}>{count}</span>
              </Link>
            );
          })}
        </nav>

        <form data-tour="recherche" className="flex w-full gap-2 sm:w-auto" role="search">
          <Button ref={filterButton} type="button" variant="outline" className="max-lg:h-11" onClick={() => ask("filter")}><SlidersHorizontal aria-hidden />Filtrer{active.length > 0 && ` (${active.length})`}</Button>
          {active.map(({ key }) => <input key={key} type="hidden" name={key} value={filters[key]} />)}
          {apporteur && <input type="hidden" name="apporteur" value={apporteur.id} />}
          <div className="relative flex-1 sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} aria-hidden />
            <Input name="q" defaultValue={q} placeholder="Nom, email, téléphone, pays" aria-label="Rechercher une fiche (Entrée pour valider)" enterKeyHint="search" className="px-9" />
            {q && (
              <Link href={href(apporteur || active.length ? { filter: "tous" } : {})} aria-label="Effacer la recherche" className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-sunken hover:text-foreground">
                <X className="size-3.5" aria-hidden />
              </Link>
            )}
          </div>
        </form>
      </div>

      <OnlyFrom person={apporteur} clearHref={href({ q, filter, apporteur: undefined })} />

      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-[13px]">
          {active.map(({ key, label }) => (
            <Link key={key} href={href({ q, filter, [key]: undefined })} aria-label={`Retirer ${label} : ${said(key, filters[key]!)}`} className={cn(PILL, PILL_OFF, "border-line-strong text-foreground")}>
              <span className="truncate">{label} : {said(key, filters[key]!)}</span>
              <X className="size-3.5 shrink-0" aria-hidden />
            </Link>
          ))}
          <button type="button" onClick={() => ask(current ? "edit" : "save")} className="ml-1.5 cursor-pointer rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11">
            {current ? "Renommer ou supprimer ce filtre" : "Enregistrer ce filtre"}
          </button>
        </div>
      )}

      {rows.length === 0 ? (
        <div data-tour="liste" className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center">
          <p className="font-medium">{emptyTitle}</p>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">{emptyText}</p>
          <Link href={href(active.length ? { ...none, q, filter } : { filter: "tous" })} className={cn(buttonVariants({ variant: "outline" }), "max-lg:h-11")}>{active.length ? "Retirer les filtres" : "Voir toutes les fiches"}</Link>
        </div>
      ) : (
        <div data-tour="liste" className="@container overflow-hidden rounded-xl border border-line bg-card">
          <div className={cn(GRID, "bg-sunken")}>
            <SelectAll selection={selection} />
            <span className="eyebrow">Contact</span>
            <span className="eyebrow hidden @2xl:block">Demande</span>
            <span className="eyebrow hidden @2xl:block">Relance</span>
          </div>
          <ul>
            {rows.map((c, i) => {
              const name = fullName(c);
              const ticked = selection.has(c.id);
              const heading = group(c) && group(c) !== (i > 0 ? group(rows[i - 1]) : null) ? group(c) : null;
              return (
                <Fragment key={c.id}>
                  {heading && <li className={cn("eyebrow border-t border-line bg-sunken/50 px-3 py-1.5", heading === "En retard" && "!text-destructive")}>{heading}</li>}
                  {/* The name link covers the whole row; the checkbox and contact buttons sit above it. */}
                  <li className={cn(GRID, "relative border-t border-line", ticked ? "bg-sunken" : "hover:bg-sunken/60")}>
                    <SelectRow selection={selection} id={c.id} name={name} />
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={name} className="hidden @md:grid" />
                      <div className="min-w-0">
                        <Link href={`/admin/crm/prospects/${c.id}`} className="font-medium after:absolute after:inset-0">{name}</Link>
                        <div className="truncate text-xs text-muted-foreground">
                          {[c.phone ?? c.email, c.country, c.state === "client" ? STATE_LABEL.client : null].filter(Boolean).join(" · ")}
                        </div>
                        {c.stage && <div className="truncate text-xs @2xl:hidden">{c.destination ?? "Destination à préciser"} · {c.stage_label}</div>}
                        <Tags tags={c.tags} className="mt-1" />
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
                    <Reach name={name} phone={c.phone} email={c.email} writeHref={c.email ? `/admin/crm/prospects/${c.id}?ecrire=1` : undefined} className="relative z-10 col-start-2 @2xl:col-start-auto @2xl:justify-end" />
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
              {page > 1 && <Link href={href({ q, filter, page: page - 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>Précédent</Link>}
              {page < last_page && <Link href={href({ q, filter, page: page + 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>Suivant</Link>}
            </span>
          )}
        </nav>
      )}

      <SelectionBar selection={selection} feminine>
        {archived ? (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run(selection.ids, "restore")}>Restaurer</Button>
        ) : (
          <>
            <PostponeMenu disabled={pending} onPick={(days) => run(selection.ids, "follow_up", days)} />
            <Button size="sm" variant="outline" disabled={pending} onClick={() => ask("tag")}>Étiqueter</Button>
          </>
        )}
        {isAdmin && (
          <Button size="sm" variant="destructive" disabled={pending} onClick={() => setConfirming(selection.chosen)}>
            <Trash2 className="size-3.5" aria-hidden />
            Supprimer
          </Button>
        )}
      </SelectionBar>

      {asked?.what === "filter" && <FilterDialog key={asked.n} {...box} filters={filters} onApply={(f) => { close(); router.push(href({ ...none, vue: opened, ...f, q, filter: filter === "a_relancer" && active.length === 0 ? "tous" : filter })); }} />}
      {asked?.what === "save" && <SaveFilterDialog key={asked.n} {...box} query={query} summary={summary} opened={saved.find((s) => s.id === opened)} onSaved={(id) => { close(); router.replace(href({ q, filter, vue: id })); }} />}
      {asked?.what === "edit" && current && <EditFilterDialog key={asked.n} {...box} filter={current} onSaved={close} onDeleted={() => { close(); router.replace(href({ q, filter, vue: undefined })); }} />}
      {asked?.what === "tag" && <TagDialog key={asked.n} {...box} people={selection.chosen.map((r) => ({ id: r.id, name: r.first_name || r.last_name, tags: r.tags }))} isAdmin={isAdmin} onSaved={() => { close(); selection.clear(); }} />}

      <DeleteDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        people={(confirming ?? []).map((r) => ({ id: r.id, name: fullName(r) }))}
        archived={archived}
        onConfirm={(action) => confirming && run(confirming.map((r) => r.id), action)}
      />
    </div>
  );
}
