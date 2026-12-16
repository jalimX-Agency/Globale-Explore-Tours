import Link from "next/link";
import { Plus, Search, X } from "lucide-react";
import { followUpLabel, STATE_LABEL, type ContactList as ContactListData, type ContactRow } from "@/lib/crm-types";
import { PageHeader } from "@/components/admin/page-header";
import { buttonVariants } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Badge } from "@/components/admin/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/admin/ui/table";
import { Avatar } from "@/components/admin/ds/avatar";
import { Chip } from "@/components/admin/ds/chip";
import { Reach } from "@/components/admin/ds/reach";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "", label: "Tous", count: "all" },
  { key: "prospects", label: "Prospects", count: "prospects" },
  { key: "clients", label: "Clients", count: "clients" },
  { key: "sans_relance", label: "Sans relance", count: "sans_relance" },
] as const;

const listHref = (params: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)]));
  return `/admin/crm/prospects${q.size ? `?${q}` : ""}`;
};

function FollowUp({ row }: { row: ContactRow }) {
  if (row.stage === null) return <span className="text-muted-foreground">—</span>;
  if (!row.next_follow_up_at) return <Chip tone="problem">À planifier</Chip>;
  const { text, tone } = followUpLabel(row.next_follow_up_at);
  return tone === "neutral" ? <span className="tabular-nums">{text}</span> : <Chip tone={tone}>{text}</Chip>;
}

export function ContactList({ res, q, filter = "" }: { res: ContactListData; q?: string; filter?: string }) {
  const { page, last_page, total, counts } = res.meta;
  const filtered = Boolean(q || filter);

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
        <nav aria-label="Filtrer les fiches" className="grid w-full grid-cols-2 gap-1 rounded-xl border border-line bg-card p-1 sm:flex sm:w-auto sm:rounded-full">
          {TABS.map((t) => {
            const active = filter === t.key;
            const alert = t.key === "sans_relance" && counts.sans_relance > 0;
            return (
              <Link
                key={t.key}
                href={listHref({ q, filter: t.key })}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center justify-center gap-2 rounded-full px-3 text-[13px] whitespace-nowrap transition-colors",
                  active ? "bg-foreground font-medium text-background" : "text-muted-foreground hover:bg-sunken hover:text-foreground",
                )}
              >
                {t.label}
                <span className={cn("text-xs tabular-nums", alert && !active && "font-semibold text-destructive")}>{counts[t.count]}</span>
              </Link>
            );
          })}
        </nav>

        <form className="flex w-full gap-2 sm:w-auto" role="search">
          {filter && <input type="hidden" name="filter" value={filter} />}
          <div className="relative flex-1 sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} aria-hidden />
            <Input name="q" defaultValue={q} placeholder="Nom, email, téléphone, pays" aria-label="Rechercher une fiche (Entrée pour valider)" enterKeyHint="search" className="px-9" />
            {q && (
              <Link href={listHref({ filter })} aria-label="Effacer la recherche" className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-sunken hover:text-foreground">
                <X className="size-3.5" aria-hidden />
              </Link>
            )}
          </div>
        </form>
      </div>

      {res.data.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center">
          <p className="font-medium">{filtered ? "Aucune fiche ne correspond." : "Aucune fiche pour l'instant."}</p>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">
            {filtered ? "Essayez un autre nom, ou retirez le filtre." : "Ajoutez votre premier prospect en moins de 30 secondes."}
          </p>
          <Link href={filtered ? "/admin/crm/prospects" : "/admin/crm/prospects/new"} className={buttonVariants({ variant: "outline" })}>
            {filtered ? "Voir toutes les fiches" : "Nouveau prospect"}
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Contact</TableHead>
                <TableHead className="hidden lg:table-cell">Demande</TableHead>
                <TableHead className="hidden md:table-cell">Statut</TableHead>
                <TableHead>Relance</TableHead>
                <TableHead className="hidden text-right sm:table-cell"><span className="sr-only">Contacter</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {res.data.map((c) => {
                const name = [c.first_name, c.last_name].filter(Boolean).join(" ");
                return (
                  // The name link is stretched over the whole row; the contact buttons sit above it.
                  <TableRow key={c.id} className="relative hover:bg-sunken/60">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar name={name} className="hidden sm:grid" />
                        <div className="min-w-0">
                          <Link href={`/admin/crm/prospects/${c.id}`} className="font-medium after:absolute after:inset-0">{name}</Link>
                          <div className="truncate text-xs text-muted-foreground">{[c.email ?? c.phone, c.country].filter(Boolean).join(" · ")}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {c.stage ? (
                        <>
                          <div>{c.destination ?? "Destination à préciser"}</div>
                          <div className="text-xs text-muted-foreground">{c.stage_label}</div>
                        </>
                      ) : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Badge variant={c.state === "client" ? "success" : c.state === "prospect" ? "default" : "secondary"}>{STATE_LABEL[c.state]}</Badge>
                    </TableCell>
                    <TableCell><FollowUp row={c} /></TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Reach name={name} phone={c.phone} email={c.email} className="relative z-10 justify-end" />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {res.data.length > 0 && (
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
    </div>
  );
}
