import type { TripSummary } from "@/lib/crm-types";
import { todoText, TRIP_STATUS } from "@/lib/trip";
import { Chip } from "@/components/admin/ds/chip";
import { cn } from "@/lib/utils";

const TODO_TONE = { late: "font-semibold text-destructive", warn: "font-semibold text-[var(--color-status-warning-text)]", quiet: "text-muted-foreground" } as const;

export function TripChip({ status }: { status: TripSummary["status"] }) {
  return <Chip tone={TRIP_STATUS[status].tone}>{TRIP_STATUS[status].label}</Chip>;
}

export function TodoLine({ trip, className }: { trip: TripSummary; className?: string }) {
  return <span className={cn(TODO_TONE[trip.todo.tone], className)}>{todoText(trip).title}</span>;
}
