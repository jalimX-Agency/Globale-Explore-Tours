import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { TripSummary } from "@/lib/crm-types";
import { todoText, TRIP_STATUS, tripDates } from "@/lib/trip";
import { Chip } from "@/components/admin/ds/chip";
import { buttonVariants } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";

const TODO_TONE = { late: "font-semibold text-destructive", warn: "font-semibold text-[var(--color-status-warning-text)]", quiet: "text-muted-foreground" } as const;

export function TripChip({ status }: { status: TripSummary["status"] }) {
  return <Chip tone={TRIP_STATUS[status].tone}>{TRIP_STATUS[status].label}</Chip>;
}

export function TodoLine({ trip, className }: { trip: TripSummary; className?: string }) {
  return <span className={cn(TODO_TONE[trip.todo.tone], className)}>{todoText(trip).title}</span>;
}

/** The trip file of a request, where the request is read: its state, what is next, and the way in. */
export function TripBlock({ trip }: { trip: TripSummary }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-4 sm:px-5">
      <div className="min-w-0 space-y-1.5">
        <h3 className="eyebrow">Dossier de voyage</h3>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <TripChip status={trip.status} />
          <TodoLine trip={trip} />
        </p>
      </div>
      <Link href={`/admin/crm/dossiers/${trip.id}`} className={cn(buttonVariants(), "max-lg:h-11 max-sm:w-full")}>
        Ouvrir le dossier
        <ArrowRight aria-hidden />
      </Link>
    </div>
  );
}

/** A trip sold without any request here: it stands on its own in the client's record. */
export function TripPanel({ trip }: { trip: TripSummary }) {
  return (
    <section className="overflow-clip rounded-xl border border-line bg-card">
      <div className="p-4 sm:p-5">
        <h2 className="font-display text-xl leading-tight font-medium">{trip.destination ?? "Voyage"}</h2>
        <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">{tripDates(trip)} · {trip.reference}</p>
      </div>
      <TripBlock trip={trip} />
    </section>
  );
}
