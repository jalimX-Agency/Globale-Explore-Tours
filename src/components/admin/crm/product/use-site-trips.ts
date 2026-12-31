"use client";

import { useEffect, useState } from "react";
import type { SiteTrip } from "@/lib/product";

// One list for the whole visit. A failure is forgotten, so the next window asks again.
let list: Promise<SiteTrip[]> | null = null;
export const loadSiteTrips = () =>
  (list ??= fetch("/admin/crm/voyages")
    .then((r) => (r.ok ? (r.json() as Promise<SiteTrip[]>) : Promise.reject(new Error(String(r.status)))))
    .catch((e) => { list = null; throw e; }));

/** `trips`: undefined while they load, null when the site did not answer. */
export function useSiteTrips() {
  const [trips, setTrips] = useState<SiteTrip[] | null | undefined>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let gone = false;
    loadSiteTrips().then((t) => !gone && setTrips(t), () => !gone && setTrips(null));
    return () => { gone = true; };
  }, [attempt]);
  return { trips, retry: () => { setTrips(undefined); setAttempt((n) => n + 1); } };
}
