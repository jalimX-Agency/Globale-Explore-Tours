"use client";

import { Badge } from "@/components/admin/ui/badge";
import { DataTable } from "@/components/admin/data-table";
import { RowThumbnail } from "@/components/admin/row-thumbnail";

type Row = { id: string; title: string; category: string; author: string; image: string; order: number };

export function BlogTable({ data }: { data: Row[] }) {
  return (
    <DataTable
      data={data}
      searchPlaceholder="Rechercher un article..."
      getSearchText={(p) => `${p.title} ${p.category} ${p.author}`}
      rowHref={(p) => `/admin/blog/${p.id}`}
      noun={["article", "articles"]}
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
