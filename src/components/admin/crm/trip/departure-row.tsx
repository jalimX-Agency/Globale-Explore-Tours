import Link from "next/link";
import { Phone } from "lucide-react";
import type { Departure, TripMissing } from "@/lib/crm-types";
import { count, missingText, whenText } from "@/lib/trip";
import { Chip } from "@/components/admin/ds/chip";
import { cn } from "@/lib/utils";

const TONE = { late: "problem", warn: "warn", quiet: "neutral" } as const;

// Whole sentences: capitals would make them hard to read.
const SAY = "h-auto min-h-6 px-2 py-0.5 text-xs font-medium tracking-normal whitespace-normal normal-case";

function Missing({ list }: { list: TripMissing[] }) {
  return list.map((m) => <Chip key={m.code} tone={TONE[m.tone]} className={SAY}>{missingText(m)}</Chip>);
}

/** Everything still missing on one trip, at a glance. `tick`: the box that selects the row. */
export function DepartureRow({ d, tick, selected }: { d: Departure; tick?: React.ReactNode; selected?: boolean }) {
  const away = d.group === "away";
  const day = away ? d.return_on : d.departure_on;
  const month = day && new Date(`${day}T00:00:00Z`).toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" });
  return (
    <li className={cn(
      "relative grid items-center gap-x-3 gap-y-1.5 px-3 py-3",
      tick ? "grid-cols-[auto_3rem_minmax(0,1fr)_2.75rem] @3xl:grid-cols-[auto_3.5rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.5fr)_2.75rem]" : "grid-cols-[3rem_minmax(0,1fr)_2.75rem] @3xl:grid-cols-[3.5rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.5fr)_2.75rem]",
      selected ? "bg-sunken" : "hover:bg-sunken/60",
    )}>
      {tick}
      <span className="text-center leading-tight">
        <span className="block font-display text-xl font-medium tabular-nums">{day ? Number(day.slice(8, 10)) : "?"}</span>
        <span className="block text-xs text-muted-foreground">{month ?? "date"}</span>
      </span>
      <span className="min-w-0">
        <Link href={`/admin/crm/dossiers/${d.id}`} className="block truncate font-medium after:absolute after:inset-0">{d.client}</Link>
        <span className="block truncate text-[13px] text-muted-foreground">{[whenText(d), d.destination ?? "Destination à préciser"].filter(Boolean).join(", ")}</span>
        <span className="block truncate text-[13px] text-muted-foreground @3xl:hidden">{count(d.travelers, "voyageur")}, {d.agencies.join(", ") || "sans agence"}</span>
      </span>
      <span className="min-w-0 text-sm @max-3xl:hidden">
        <span className="block tabular-nums">{count(d.travelers, "voyageur")}</span>
        <span className="block truncate text-[13px] text-muted-foreground">{d.agencies.join(", ") || "Sans agence"}</span>
      </span>
      <span className={cn("flex flex-wrap gap-1.5 @max-3xl:row-start-2", tick ? "@max-3xl:col-span-2 @max-3xl:col-start-3" : "@max-3xl:col-span-2 @max-3xl:col-start-2")}>
        {d.missing.length === 0 && <Chip tone={away ? "neutral" : "money"} className={SAY}>{away ? "En voyage" : "Prêt"}</Chip>}
        <Missing list={d.missing} />
      </span>
      {d.phone ? (
        <a href={`tel:${d.phone}`} aria-label={`Appeler ${d.client}`} title={d.phone} className="relative z-10 grid size-11 place-items-center rounded-full outline-none hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-brand-accent">
          <Phone className="size-4" strokeWidth={1.6} aria-hidden />
        </a>
      ) : <span />}
    </li>
  );
}
