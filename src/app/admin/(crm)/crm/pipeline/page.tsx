import Link from "next/link";
import { Plus } from "lucide-react";
import { crmFetch } from "@/lib/crm";
import { buttonVariants } from "@/components/admin/ui/button";
import { PageHeader } from "@/components/admin/page-header";
import type { BoardCard, Paginated } from "@/lib/crm-types";
import { cn } from "@/lib/utils";
import { Board } from "./board";

export const metadata = { title: "Pipeline" };

export default async function PipelinePage() {
  const res = await crmFetch<Paginated<BoardCard>>("/requests?per_page=200");
  return (
    <div className="space-y-5">
      <PageHeader
        title="Pipeline"
        action={
          <Link href="/admin/crm/prospects/new" className={cn(buttonVariants({ variant: "accent" }), "max-lg:h-11")}>
            <Plus className="size-4" aria-hidden />
            Nouveau prospect
          </Link>
        }
      />
      <Board initial={res.data} total={res.meta.total} />
    </div>
  );
}
