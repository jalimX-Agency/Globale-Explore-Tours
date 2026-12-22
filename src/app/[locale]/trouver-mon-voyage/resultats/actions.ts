"use server";

import { getTours, toCard } from "@/lib/siteData";
import type { TourCardData } from "@/components/get/TourCard";
import { TRIP_FINDER_PAGE_SIZE, findTrips, type TripFinderSort } from "./lib";

// Called by the client "Load more" button — appends the next page without touching the URL,
// same as the initial page.tsx load but page-number driven instead of searchParams-driven.
export async function loadMoreTripFinderResults(
  feeling: string | undefined,
  when: string | undefined,
  sort: TripFinderSort,
  page: number
): Promise<TourCardData[]> {
  const start = (page - 1) * TRIP_FINDER_PAGE_SIZE;
  return findTrips(await getTours(), feeling, when, sort).slice(start, start + TRIP_FINDER_PAGE_SIZE).map(toCard);
}
