"use server";

import { crmFetch } from "@/lib/crm";
import type { TourState } from "@/lib/tours";

/** Keeps what this person has seen, whether visits open by themselves, or starts everything again. */
export async function saveTours(change: { page: string; version: number } | { auto: boolean } | { reset: true }): Promise<TourState | null> {
  return crmFetch<TourState>("/tours", { method: "PUT", body: change }).catch(() => null);
}
