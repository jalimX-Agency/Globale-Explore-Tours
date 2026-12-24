"use client";

import { useMemo } from "react";
import { Badge } from "@/components/admin/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/admin/ui/tabs";
import { DataTable } from "@/components/admin/data-table";
import { BulkDelete, useBulk } from "@/components/admin/bulk";
import { listNames } from "@/components/admin/crm/selection";
import { chosen, type ListFilter, type ListSort } from "@/components/admin/list-filters";
import { useListParams } from "@/components/admin/list-params";
import { RowThumbnail } from "@/components/admin/row-thumbnail";
import { toast } from "sonner";
import { bulkDeleteExperiences } from "./actions";
import { ExperienceRowMenu } from "./experience-row-menu";

const TRAVELER_TYPE_LABELS: Record<string, string> = {
  family: "Famille",
  couples: "Couples",
  groups: "Groupes",
  honeymoon: "Lune de miel",
  solo: "Solo",
};

const THEME_FILTER_LABELS: Record<string, string> = {
  adventure: "Aventure",
  culture: "Culture",
  relax: "Détente",
  family: "Famille",
  cruise: "Croisière",
};

const SORT_OPTIONS = {
  updated: "Dernière modification",
  name: "Nom",
  order: "Ordre",
} as const;
type SortKey = keyof typeof SORT_OPTIONS;

type Row = {
  id: string;
  slug: string;
  heroTitle: string;
  kind: string;
  travelerTypeKey: string;
  filterTheme: string;
  cardImage: string;
  order: number;
  updatedAt: Date;
  _count: { children: number };
};

function typeName(e: Row) {
  if (e.kind === "who" && e.travelerTypeKey) return TRAVELER_TYPE_LABELS[e.travelerTypeKey] ?? e.travelerTypeKey;
  return e.filterTheme && (THEME_FILTER_LABELS[e.filterTheme] ?? e.filterTheme);
}

function TypeBadge(e: Row) {
  const name = typeName(e);
  return name ? <Badge variant="outline">{name}</Badge> : <span className="text-muted-foreground">—</span>;
}

function sortRows(rows: Row[], sort: SortKey): Row[] {
  const sorted = [...rows];
  if (sort === "updated") sorted.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  else if (sort === "name") sorted.sort((a, b) => (a.heroTitle || "").localeCompare(b.heroTitle || "", "fr"));
  else sorted.sort((a, b) => a.order - b.order);
  return sorted;
}

const SORT: ListSort = { options: Object.entries(SORT_OPTIONS).map(([value, label]) => ({ value, label })), fallback: "updated" };

// One tab's worth of the list. Its type and sort come from the URL, like the search and page of DataTable.
function ExperienceKindTab({ rows, typeLabel }: { rows: Row[]; typeLabel: "traveler" | "theme" }) {
  const { params } = useListParams();

  const filters = useMemo<ListFilter[]>(() => {
    const keys = new Set(rows.map((r) => (typeLabel === "traveler" ? r.travelerTypeKey : r.filterTheme)).filter(Boolean));
    if (keys.size === 0) return [];
    const labels = typeLabel === "traveler" ? TRAVELER_TYPE_LABELS : THEME_FILTER_LABELS;
    return [
      {
        key: "type",
        label: typeLabel === "traveler" ? "Type" : "Thème",
        options: Array.from(keys, (k) => ({ value: k, label: labels[k] ?? k })),
        all: typeLabel === "traveler" ? "Tous les types" : "Tous les thèmes",
        width: "w-40",
      },
    ];
  }, [rows, typeLabel]);

  const filtered = useMemo(() => {
    const type = filters[0] && chosen(filters[0], params)?.value;
    const byType = type ? rows.filter((r) => (typeLabel === "traveler" ? r.travelerTypeKey : r.filterTheme) === type) : rows;
    return sortRows(byType, (chosen({ key: "sort", options: SORT.options }, params)?.value ?? SORT.fallback) as SortKey);
  }, [rows, filters, params, typeLabel]);

  const columns = [
    {
      header: "Expérience",
      cell: (e: Row) => (
        <div className="flex items-center gap-2.5">
          <RowThumbnail src={e.cardImage} alt={e.heroTitle} />
          <span className="font-medium text-foreground">{e.heroTitle || "(sans titre)"}</span>
        </div>
      ),
    },
    { header: typeLabel === "traveler" ? "Type" : "Thème", cell: TypeBadge },
    {
      header: "Sous-pages",
      className: "text-right tabular-nums text-muted-foreground",
      cell: (e: Row) => e._count.children,
    },
    {
      header: "",
      className: "w-10",
      cell: (e: Row) => <ExperienceRowMenu id={e.id} slug={e.slug} childCount={e._count.children} />,
    },
  ];

  const menu = (e: Row) => <ExperienceRowMenu id={e.id} slug={e.slug} childCount={e._count.children} />;

  return (
    <DataTable
      data={filtered}
      noun={["expérience", "expériences"]}
      searchPlaceholder="Rechercher des expériences..."
      getSearchText={(e) => e.heroTitle}
      rowHref={(e) => `/admin/experiences/${e.id}`}
      columns={columns}
      card={(e) => ({
        image: e.cardImage,
        title: e.heroTitle || "(sans titre)",
        meta: [typeName(e), e._count.children > 0 && `${e._count.children} sous-page${e._count.children > 1 ? "s" : ""}`].filter(Boolean).join(" · "),
      })}
      cardAction={menu}
      filters={filters}
      sort={SORT}
      pageSizeOptions={[10, 25, 50]}
      feminine
      bulk={(picked, clear) => <BulkActions chosen={picked} clear={clear} />}
    />
  );
}

const KINDS = [
  { value: "who", label: "Qui voyage", typeLabel: "traveler" },
  { value: "what", label: "Que faire", typeLabel: "theme" },
  { value: "private", label: "Voyage privé", typeLabel: "theme" },
] as const;

export function ExperiencesTable({ data }: { data: Row[] }) {
  const { params, set } = useListParams();
  const tab = KINDS.find((k) => k.value === params.get("tab"))?.value ?? "who";

  return (
    // Another tab is another list: it starts at its first page, without the filters of the previous one.
    <Tabs value={tab} onValueChange={(v) => set({ tab: v === "who" ? null : v, q: null, page: null, type: null })}>
      <TabsList variant="line" className="border-b border-border max-md:overflow-x-auto max-md:overflow-y-hidden max-md:[scrollbar-width:none]">
        {KINDS.map((k) => (
          <TabsTrigger key={k.value} value={k.value} className="max-md:min-h-11">
            {k.label} ({data.filter((e) => e.kind === k.value).length})
          </TabsTrigger>
        ))}
      </TabsList>
      {KINDS.map((k) => (
        <TabsContent key={k.value} value={k.value} className="pt-5">
          <ExperienceKindTab rows={data.filter((e) => e.kind === k.value)} typeLabel={k.typeLabel} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

const s = (n: number) => (n > 1 ? "s" : "");

function BulkActions({ chosen: rows, clear }: { chosen: Row[]; clear: () => void }) {
  const { pending, run } = useBulk();
  const n = rows.length;
  const children = rows.reduce((sum, e) => sum + e._count.children, 0);
  return (
    <BulkDelete
      pending={pending}
      title={`Supprimer définitivement ${n} expérience${s(n)}\u00a0?`}
      onConfirm={() => run(() => bulkDeleteExperiences(rows.map((e) => e.id)), (done) => {
        toast.success(`${done} expérience${s(done)} supprimée${s(done)}`);
        clear();
      })}
    >
      <p><strong className="text-foreground">{listNames(rows.map((e) => e.heroTitle || "(sans titre)"))}</strong></p>
      {children > 0 && <p className="font-medium text-destructive">{children > 1 ? `${children} sous-pages seront aussi supprimées.` : "1 sous-page sera aussi supprimée."}</p>}
      <p>{n > 1 ? "Leurs pages publiques cesseront" : "Sa page publique cessera"} de fonctionner. Les voyages restent. Cette action est irréversible.</p>
    </BulkDelete>
  );
}
