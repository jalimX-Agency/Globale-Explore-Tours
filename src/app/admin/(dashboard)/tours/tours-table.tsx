"use client";

import { useMemo } from "react";
import { Badge } from "@/components/admin/ui/badge";
import { DataTable } from "@/components/admin/data-table";
import { BulkChanges, BulkDelete, featureChanges, useBulk } from "@/components/admin/bulk";
import { listNames } from "@/components/admin/crm/selection";
import { chosen, type ListFilter, type ListSort } from "@/components/admin/list-filters";
import { useListParams } from "@/components/admin/list-params";
import { RowThumbnail } from "@/components/admin/row-thumbnail";
import { Eye, EyeOff, Star } from "lucide-react";
import { toast } from "sonner";
import { bulkTours, type TourBulkAction } from "./actions";
import { THEMES, TRAVELER_TYPES, FORMATS } from "./schema";

const THEME_LABELS = Object.fromEntries(THEMES.map((t) => [t.value, t.label]));
const SORT_OPTIONS = { order: "Ordre", name: "Nom", price: "Prix", updated: "Dernière modification" } as const;
type SortKey = keyof typeof SORT_OPTIONS;

type Row = {
  id: string;
  name: string;
  image: string;
  price: number;
  currency: string;
  theme: string;
  travelerTypes: string;
  featured: boolean;
  hidden: boolean;
  format: string;
  order: number;
  updatedAt: Date;
  destination: { id: string; name: string; region: string };
};

function sortRows(rows: Row[], sort: SortKey): Row[] {
  const sorted = [...rows];
  if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name, "fr"));
  else if (sort === "price") sorted.sort((a, b) => a.price - b.price);
  else if (sort === "updated") sorted.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  else sorted.sort((a, b) => a.order - b.order);
  return sorted;
}

const SORT: ListSort = { options: Object.entries(SORT_OPTIONS).map(([value, label]) => ({ value, label })), fallback: "order" };
const TOGGLES = [{ key: "featured", label: "Mis en avant uniquement" }];
const price = (t: Row) => `${t.price.toLocaleString("fr-FR")} ${t.currency}`;

export function ToursTable({ data }: { data: Row[] }) {
  const { params } = useListParams();

  const filters = useMemo<ListFilter[]>(() => {
    const seen = new Map(data.map((t) => [t.destination.id, t.destination.name]));
    const destinations = Array.from(seen, ([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, "fr"));
    return [
      { key: "destination", label: "Destination", options: destinations, all: "Toutes les destinations", width: "w-48" },
      { key: "theme", label: "Thème", options: THEMES, all: "Tous les thèmes", width: "w-40" },
      { key: "voyageurs", label: "Voyageurs", options: TRAVELER_TYPES, all: "Tous les voyageurs" },
      { key: "format", label: "Format", options: FORMATS, all: "Tous les formats" },
    ];
  }, [data]);

  const filtered = useMemo(() => {
    const [destination, theme, traveler, format] = filters.map((f) => chosen(f, params)?.value);
    const rows = data.filter(
      (t) =>
        (!destination || t.destination.id === destination) &&
        (!theme || t.theme === theme) &&
        (!traveler || t.travelerTypes.split(",").some((s) => s.trim() === traveler)) &&
        (!format || t.format === format) &&
        (params.get("featured") !== "1" || t.featured),
    );
    return sortRows(rows, (chosen({ key: "sort", options: SORT.options }, params)?.value ?? SORT.fallback) as SortKey);
  }, [data, filters, params]);

  const columns = [
    {
      header: "Voyage",
      className: "min-w-64 whitespace-normal",
      cell: (t: Row) => (
        <div className="flex items-center gap-2.5">
          <RowThumbnail src={t.image} alt={t.name} />
          <span className="font-medium text-foreground">{t.name}</span>
        </div>
      ),
    },
    { header: "Destination", cell: (t: Row) => <span className="text-muted-foreground">{t.destination.name}</span> },
    {
      header: "Thème",
      cell: (t: Row) =>
        t.theme ? (
          <Badge variant="outline">
            {THEME_LABELS[t.theme] ?? t.theme}
          </Badge>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      header: "Prix",
      className: "text-right tabular-nums",
      cell: price,
    },
    {
      header: "Statut",
      cell: (t: Row) => (t.hidden ? <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">Masqué</span> : <span className="text-xs text-muted-foreground">En ligne</span>),
    },
    {
      header: "Mis en avant",
      className: "text-right",
      cell: (t: Row) => (t.featured ? <Star className="ml-auto size-3.5 fill-brand-accent text-brand-accent" /> : <span className="text-muted-foreground">—</span>),
    },
  ];

  return (
    <DataTable
      data={filtered}
      noun={["voyage", "voyages"]}
      searchPlaceholder="Rechercher un voyage..."
      getSearchText={(t) => `${t.name} ${t.destination.name}`}
      rowHref={(t) => `/admin/tours/${t.id}`}
      columns={columns}
      card={(t) => ({ image: t.image, title: t.name, meta: [t.destination.name, price(t), t.hidden && "Masqué"].filter(Boolean).join(" · ") })}
      filters={filters}
      toggles={TOGGLES}
      sort={SORT}
      pageSizeOptions={[10, 25, 50]}
      bulk={(chosen, clear) => <BulkActions chosen={chosen} clear={clear} />}
    />
  );
}

const s = (n: number) => (n > 1 ? "s" : "");

const SAID: Record<TourBulkAction, (n: number) => string> = {
  show: (n) => `${n} voyage${s(n)} en ligne`,
  hide: (n) => `${n} voyage${s(n)} masqué${s(n)} du site`,
  feature: (n) => `${n} voyage${s(n)} mis en avant`,
  unfeature: (n) => `${n} voyage${s(n)} retiré${s(n)} de la mise en avant`,
  delete: (n) => `${n} voyage${s(n)} supprimé${s(n)}`,
};
const OPPOSITE = { show: "hide", hide: "show", feature: "unfeature", unfeature: "feature" } as const;

function BulkActions({ chosen, clear }: { chosen: Row[]; clear: () => void }) {
  const { pending, run } = useBulk();
  const n = chosen.length;
  const online = chosen.filter((t) => !t.hidden).length;

  const change = (action: keyof typeof OPPOSITE) => {
    // Only the trips that really change, so that "Annuler" puts back exactly those.
    const ids = chosen.filter((t) => (action === "show" ? t.hidden : action === "hide" ? !t.hidden : action === "feature" ? !t.featured : t.featured)).map((t) => t.id);
    run(() => bulkTours(ids, action), (done) => {
      toast.success(SAID[action](done), {
        action: { label: "Annuler", onClick: () => run(() => bulkTours(ids, OPPOSITE[action]), () => toast.success("Modification annulée")) },
      });
      clear();
    });
  };

  return (
    <>
      <BulkChanges
        pending={pending}
        changes={[
          online < n && { label: "Mettre en ligne", icon: <Eye aria-hidden />, onPick: () => change("show") },
          online > 0 && { label: "Masquer du site", icon: <EyeOff aria-hidden />, onPick: () => change("hide") },
          ...featureChanges(chosen, change),
        ]}
      />
      <BulkDelete
        pending={pending}
        title={`Supprimer définitivement ${n} voyage${s(n)}\u00a0?`}
        onConfirm={() => run(() => bulkTours(chosen.map((t) => t.id), "delete"), (done) => {
          toast.success(SAID.delete(done));
          clear();
        })}
      >
        <p><strong className="text-foreground">{listNames(chosen.map((t) => t.name))}</strong></p>
        <p>Programme, hôtels et photos seront supprimés. Cette action est irréversible.</p>
        {online > 0 && <p>{online === 1 ? "1 est en ligne" : `${online} sont en ligne`} : pour retirer un voyage du site sans le perdre, choisissez plutôt Modifier, puis Masquer du site.</p>}
      </BulkDelete>
    </>
  );
}
