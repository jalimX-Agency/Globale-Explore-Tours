import Link from "next/link";
import { crmFetch } from "@/lib/crm";
import { buttonVariants } from "@/components/admin/ui/button";
import { PageHeader } from "@/components/admin/page-header";
import type { BoardCard, Paginated } from "@/lib/crm-types";
import { Board } from "./board";

export const metadata = { title: "Pipeline" };

export default async function PipelinePage() {
  const res = await crmFetch<Paginated<BoardCard>>("/requests?per_page=200");
  return (
    <div className="space-y-5">
      <PageHeader
        title="Pipeline"
        action={
          <Link href="/admin/crm/prospects/new" className={buttonVariants({ variant: "accent" })}>
            Nouveau prospect
          </Link>
        }
      />
      <Board initial={res.data} total={res.meta.total} />
    </div>
  );
}
