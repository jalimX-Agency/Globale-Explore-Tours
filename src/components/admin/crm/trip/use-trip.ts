"use client";

import { useCallback, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import type { TripDetail } from "@/lib/crm-types";
import type { TripResult } from "@/app/admin/(crm)/crm/dossiers/actions";
import { TRIP_STATUS } from "@/lib/trip";

export const FAILED = "Le CRM n'a pas répondu. Réessayez.";

export type Undo = () => Promise<TripResult>;

export type Applied = (TripResult & { trip: TripDetail; before: TripDetail }) | { trip?: never; before?: never; error: string };

/** The file on screen: each change replaces it with the one the CRM sends back. */
export function useTrip(initial: TripDetail) {
  const [trip, setTrip] = useState(initial);
  const latest = useRef(initial);

  /** Runs a change and returns the new file with the one it replaces, or what went wrong. */
  const apply = useCallback(async (work: () => Promise<TripResult>): Promise<Applied> => {
    try {
      const res = await work();
      if (!res.trip) return res;
      const before = latest.current;
      latest.current = res.trip;
      setTrip(res.trip);
      return { ...res, before };
    } catch (e) {
      unstable_rethrow(e);
      return { error: FAILED };
    }
  }, []);

  /** Says what was done, the new state when it moved, and offers to undo it. Silent when there is nothing to say. */
  const say = useCallback((message: string, { before, trip: after }: { before: TripDetail; trip: TripDetail }, undo?: Undo) => {
    const moved = before.status !== after.status && after.status !== "annule" && before.status !== "annule";
    const text = [message, moved && `Dossier ${TRIP_STATUS[after.status].label.toLowerCase()}.`].filter(Boolean).join(" ");
    // One message at a time: an older "Défaire" would undo out of order.
    if (text) toast.success(text, {
      id: "trip",
      duration: 8000,
      action: undo && {
        label: "Défaire",
        onClick: async () => {
          const res = await apply(undo);
          if (res.error) toast.error(res.error);
          else toast.success("C'est défait.");
        },
      },
    });
  }, [apply]);

  return { trip, apply, say };
}

export type TripApi = ReturnType<typeof useTrip>;
