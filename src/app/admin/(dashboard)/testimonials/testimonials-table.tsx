"use client";

import { Badge } from "@/components/admin/ui/badge";
import { DataTable } from "@/components/admin/data-table";
import { BulkDelete, useBulk } from "@/components/admin/bulk";
import { listNames } from "@/components/admin/crm/selection";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { bulkDeleteTestimonials } from "./actions";

export type TestimonialRow = {
  id: string;
  quote: string;
  author: string;
  location: string;
  rating: number;
  source: string;
  order: number;
};

const SOURCE_LABEL: Record<string, string> = {
  website: "Site web",
  tripadvisor: "TripAdvisor",
  google: "Google",
};

export function TestimonialsTable({
  data,
  onRowClick,
}: {
  data: TestimonialRow[];
  onRowClick: (row: TestimonialRow) => void;
}) {
  return (
    <DataTable
      data={data}
      searchPlaceholder="Rechercher un témoignage..."
      getSearchText={(t) => `${t.author} ${t.location} ${t.quote}`}
      onRowClick={onRowClick}
      noun={["témoignage", "témoignages"]}
      bulk={(chosen, clear) => <BulkActions chosen={chosen} clear={clear} />}
      card={(t) => ({ title: `« ${t.quote} »`, meta: `${t.author} · ${t.rating}/5 · ${SOURCE_LABEL[t.source] ?? t.source}` })}
      columns={[
        {
          header: "Témoignage",
          className: "max-w-xs",
          cell: (t) => <span className="block truncate text-foreground">« {t.quote} »</span>,
        },
        {
          header: "Auteur",
          cell: (t) => (
            <div>
              <div className="font-medium text-foreground">{t.author}</div>
              {t.location && <div className="text-xs text-muted-foreground">{t.location}</div>}
            </div>
          ),
        },
        {
          header: "Note",
          cell: (t) => (
            <span className="flex items-center gap-1 text-muted-foreground">
              {t.rating} <Star className="size-3.5 fill-brand-accent text-brand-accent" />
            </span>
          ),
        },
        {
          header: "Source",
          cell: (t) => (
            <Badge variant="outline">
              {SOURCE_LABEL[t.source] ?? t.source}
            </Badge>
          ),
        },
      ]}
    />
  );
}

const s = (n: number) => (n > 1 ? "s" : "");

function BulkActions({ chosen, clear }: { chosen: TestimonialRow[]; clear: () => void }) {
  const { pending, run } = useBulk();
  const n = chosen.length;
  return (
    <BulkDelete
      pending={pending}
      title={`Supprimer définitivement ${n} témoignage${s(n)}\u00a0?`}
      onConfirm={() => run(() => bulkDeleteTestimonials(chosen.map((t) => t.id)), (done) => {
        toast.success(`${done} témoignage${s(done)} supprimé${s(done)}`);
        clear();
      })}
    >
      <p><strong className="text-foreground">{listNames(chosen.map((t) => t.author))}</strong></p>
      <p>{n > 1 ? "Ils disparaîtront" : "Il disparaîtra"} du site. Cette action est irréversible.</p>
    </BulkDelete>
  );
}
