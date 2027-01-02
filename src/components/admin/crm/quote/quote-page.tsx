"use client";

import { ArrowLeft } from "lucide-react";
import type { QuoteDetail } from "@/lib/crm-types";
import type { Paper } from "@/lib/quote";
import { HelpButton } from "@/components/admin/help/help";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { ListLink } from "@/components/admin/list-link";
import { Segmented } from "@/components/admin/editor/list";
import { TOUCH } from "@/components/admin/editor/touch";
import { cn } from "@/lib/utils";
import { QuoteChip } from "./quote-parts";
import { QuotePaper } from "./quote-paper";

export type QuoteTab = "saisie" | "apercu";

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-b border-line py-5 first:pt-0 last:border-b-0">
      <h2 className="font-display text-lg leading-none font-medium">{title}</h2>
      {children}
    </section>
  );
}

/** The frame of a quote, being written or already sent: what it says on the left, the paper on the right. */
export function QuotePage({ quote: q, paper, tab, onTab, formLabel, status, actions, bottom, problem, children }: {
  quote: QuoteDetail;
  paper: Paper;
  tab: QuoteTab;
  onTab: (tab: QuoteTab) => void;
  formLabel: string;
  status?: React.ReactNode;
  actions: React.ReactNode;
  /** The bar at the bottom of a phone. */
  bottom: React.ReactNode;
  problem?: React.ReactNode;
  children: React.ReactNode;
}) {
  const client = { label: q.contact.name, href: `/admin/crm/prospects/${q.contact.id}` };
  return (
    <div className={cn(TOUCH, "max-lg:flex max-lg:min-h-[calc(100dvh-6rem)] max-lg:flex-col [&_:is(input,textarea)]:scroll-mt-20 [&_:is(input,textarea)]:scroll-mb-28 lg:[&_:is(input,textarea)]:scroll-mt-44")}>
      <div className="-mx-4 space-y-3 border-b border-line bg-background px-4 pb-3 sm:-mx-6 sm:px-6 lg:sticky lg:top-0 lg:z-10 lg:-mx-8 lg:px-8 lg:pt-1">
        <div className="max-lg:hidden">
          <AdminBreadcrumb items={[{ label: "CRM", href: "/admin/crm" }, client, { label: "Devis" }]} />
        </div>
        <ListLink href={client.href} className="-mt-3 -mb-1 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground lg:hidden">
          <ArrowLeft aria-hidden className="size-4" />
          {client.label}
        </ListLink>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 max-lg:basis-full">
            <h1 className="font-heading text-xl font-medium uppercase lg:text-2xl">Devis {q.reference}</h1>
            <HelpButton />
            {q.version > 1 && <span className="text-sm text-muted-foreground">version {q.version}</span>}
            <QuoteChip status={q.status} />
          </div>
          <div className="flex items-center gap-3 max-lg:hidden">{status}{actions}</div>
        </div>
        {problem && <div className="max-lg:hidden">{problem}</div>}
        <div className="xl:hidden">
          <Segmented label="Affichage" value={tab} onChange={onTab} options={[{ value: "saisie", label: formLabel }, { value: "apercu", label: "Aperçu PDF" }]} />
        </div>
      </div>

      <div className="grid flex-1 items-start gap-8 pt-5 xl:grid-cols-[minmax(0,1fr)_34%]">
        <div data-tour="saisie" className={cn("min-w-0", tab !== "saisie" && "max-xl:hidden")}>{children}</div>
        <div data-tour="papier" className={cn("mx-auto w-full max-w-2xl min-w-0 xl:sticky xl:top-28", tab !== "apercu" && "max-xl:hidden")}>
          <QuotePaper quote={paper} />
        </div>
      </div>

      <div className="sticky bottom-0 z-20 -mx-4 mt-6 -mb-5 space-y-2 border-t border-line bg-card px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:hidden">
        {problem}
        {bottom}
      </div>
    </div>
  );
}
