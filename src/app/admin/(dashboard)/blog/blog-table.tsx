"use client";

import { Badge } from "@/components/admin/ui/badge";
import { DataTable } from "@/components/admin/data-table";
import { BulkDelete, useBulk } from "@/components/admin/bulk";
import { listNames } from "@/components/admin/crm/selection";
import { RowThumbnail } from "@/components/admin/row-thumbnail";
import { toast } from "sonner";
import { bulkDeletePosts } from "./actions";

type Row = { id: string; title: string; category: string; author: string; image: string; order: number };

export function BlogTable({ data }: { data: Row[] }) {
  return (
    <DataTable
      data={data}
      searchPlaceholder="Rechercher un article..."
      getSearchText={(p) => `${p.title} ${p.category} ${p.author}`}
      rowHref={(p) => `/admin/blog/${p.id}`}
      noun={["article", "articles"]}
      bulk={(chosen, clear) => <BulkActions chosen={chosen} clear={clear} />}
      card={(p) => ({ image: p.image, title: p.title, meta: [p.category, p.author].filter(Boolean).join(" · ") })}
      columns={[
        {
          header: "Titre",
          cell: (p) => (
            <div className="flex items-center gap-2.5">
              <RowThumbnail src={p.image} alt={p.title} />
              <span className="font-medium text-foreground">{p.title}</span>
            </div>
          ),
        },
        {
          header: "Catégorie",
          cell: (p) =>
            p.category ? (
              <Badge variant="outline" className="font-normal text-muted-foreground">
                {p.category}
              </Badge>
            ) : (
              <span className="text-muted-foreground">—</span>
            ),
        },
        { header: "Auteur", cell: (p) => p.author || <span className="text-muted-foreground">—</span> },
        { header: "Ordre", className: "text-right tabular-nums text-muted-foreground", cell: (p) => p.order },
      ]}
    />
  );
}

const s = (n: number) => (n > 1 ? "s" : "");

function BulkActions({ chosen, clear }: { chosen: Row[]; clear: () => void }) {
  const { pending, run } = useBulk();
  const n = chosen.length;
  return (
    <BulkDelete
      pending={pending}
      title={`Supprimer définitivement ${n} article${s(n)}\u00a0?`}
      onConfirm={() => run(() => bulkDeletePosts(chosen.map((p) => p.id)), (done) => {
        toast.success(`${done} article${s(done)} supprimé${s(done)}`);
        clear();
      })}
    >
      <p><strong className="text-foreground">{listNames(chosen.map((p) => p.title))}</strong></p>
      <p>{n > 1 ? "Leurs pages publiques cesseront" : "Sa page publique cessera"} de fonctionner. Cette action est irréversible.</p>
    </BulkDelete>
  );
}
