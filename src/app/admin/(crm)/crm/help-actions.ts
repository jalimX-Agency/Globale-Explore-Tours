"use server";

import { crmFetch } from "@/lib/crm";
import type { TourState } from "@/lib/tours";

/** Keeps what this person has seen, or whether visits open by themselves. */
export async function saveTours(change: { page: string; version: number } | { auto: boolean }): Promise<TourState | null> {
  return crmFetch<TourState>("/tours", { method: "PUT", body: change }).catch(() => null);
}
