// Plain helpers shared by page.tsx (server) and actions.ts ("use server") — kept out of
// actions.ts because a "use server" file may only export async functions; everything else
// (constants, types, sync helpers) has to live elsewhere.
import type { SiteTour } from "@/lib/siteData";

export const TRIP_FINDER_PAGE_SIZE = 12;

export type TripFinderSort = "recommended" | "price-asc" | "price-desc";

/** The visible trips matching the visitor's answers, sorted. `tours` comes from getTours(). */
export function findTrips(tours: SiteTour[], feeling: string | undefined, when: string | undefined, sort: TripFinderSort) {
  return tours
    .filter((t) => (!feeling || t.feeling === feeling) && (!when || t.bestMonths === "" || t.bestMonths.includes(when)))
    .sort((a, b) => (sort === "price-asc" ? a.price - b.price : sort === "price-desc" ? b.price - a.price : a.order - b.order));
}
