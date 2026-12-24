"use client";

import { Badge } from "@/components/admin/ui/badge";
import { DataTable } from "@/components/admin/data-table";
import { BulkChanges, BulkDelete, featureChanges, useBulk } from "@/components/admin/bulk";
import { listNames } from "@/components/admin/crm/selection";
import { RowThumbnail } from "@/components/admin/row-thumbnail";
import { Star, Route } from "lucide-react";
import { toast } from "sonner";
import { bulkDestinations } from "./actions";

type Row = {
  id: string;
  name: string;
  region: string;
  heroImage: string;
  order: number;
  featured: boolean;
  _count: { tours: number };
};

// Split out from page.tsx (a server component) because column definitions carry render
// functions, and Server Components can't pass plain functions as props to Client
// Components across the RSC boundary — only the serializable `data` prop crosses that line.
export function DestinationsTable({ data }: { data: Row[] }) {
  return (
    <DataTable
      data={data}
      searchPlaceholder="Rechercher une destination..."
      getSearchText={(d) => `${d.name} ${d.region}`}
      rowHref={(d) => `/admin/destinations/${d.id}`}
      noun={["destination", "destinations"]}
      feminine
      bulk={(chosen, clear) => <BulkActions chosen={chosen} clear={clear} />}
      card={(d) => ({ image: d.heroImage, title: d.name, meta: `${d.region} · ${d._count.tours} voyage${d._count.tours > 1 ? "s" : ""}` })}
      columns={[
        {
          header: "Nom",
          cell: (d) => (
            <div className="flex items-center gap-2.5">
              <RowThumbnail src={d.heroImage} alt={d.name} />
              <span className="flex items-center gap-2 font-medium text-foreground">
                {d.name}
                {d.featured && <Star className="size-3.5 fill-brand-accent text-brand-accent" />}
              </span>
            </div>
          ),
        },
        {
          header: "Région",
          cell: (d) => (
            <Badge variant="outline" className="font-normal text-muted-foreground">
              {d.region}
            </Badge>
          ),
        },
        {
          header: "Voyages",
          className: "text-right tabular-nums",
          cell: (d) => (
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Route className="size-3.5" />
              {d._count.tours}
            </span>
          ),
        },
        { header: "Ordre", className: "text-right tabular-nums text-muted-foreground", cell: (d) => d.order },
      ]}
    />
  );
}

const s = (n: number) => (n > 1 ? "s" : "");

function BulkActions({ chosen, clear }: { chosen: Row[]; clear: () => void }) {
  const { pending, run } = useBulk();
  const empty = chosen.filter((d) => d._count.tours === 0);
  const kept = chosen.filter((d) => d._count.tours > 0);
  const n = empty.length;

  const change = (action: "feature" | "unfeature") =>
    run(() => bulkDestinations(chosen.map((d) => d.id), action), (done) => {
      toast.success(`${done} destination${s(done)} ${action === "feature" ? "mise" : "retirée"}${s(done)} ${action === "feature" ? "en avant" : "de la mise en avant"}`);
      clear();
    });

  return (
    <>
      <BulkChanges pending={pending} changes={featureChanges(chosen, change)} />
      <BulkDelete
        pending={pending}
        title={n > 0 ? `Supprimer définitivement ${n} destination${s(n)}\u00a0?` : "Rien à supprimer ici"}
        onConfirm={n > 0 ? () => run(() => bulkDestinations(empty.map((d) => d.id), "delete"), (done) => {
          toast.success(`${done} destination${s(done)} supprimée${s(done)}`);
          clear();
        }) : undefined}
      >
        {n > 0 && (
          <>
            <p><strong className="text-foreground">{listNames(empty.map((d) => d.name))}</strong></p>
            <p>Textes, équipe, questions fréquentes et photos seront supprimés. Cette action est irréversible.</p>
          </>
        )}
        {kept.length > 0 && (
          <p>
            {listNames(kept.map((d) => d.name))} : {kept.length > 1 ? "conservées" : "conservée"}, car des voyages y sont rattachés (même masqués). Supprimez ou déplacez d&apos;abord ces voyages.
          </p>
        )}
      </BulkDelete>
    </>
  );
}
