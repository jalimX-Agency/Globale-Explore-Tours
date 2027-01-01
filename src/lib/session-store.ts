"use client";

import { useSyncExternalStore } from "react";

// Small notes kept for the time of a browser tab. Reading is guarded: a private window may refuse storage.
const CHANGED = "session-store";

export function keep(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {}
  window.dispatchEvent(new Event(CHANGED));
}

export function recall(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Nothing typed about someone stays in this tab once their data is erased. Every key starts with "what:number|". */
export function forgetDrafts(contactId: number) {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.split("|")[0].endsWith(`:${contactId}`)) sessionStorage.removeItem(key);
  } catch {}
  window.dispatchEvent(new Event(CHANGED));
}

const subscribe = (run: () => void) => {
  window.addEventListener(CHANGED, run);
  return () => window.removeEventListener(CHANGED, run);
};

/** The first key kept under this prefix, or null. */
export function useKept(prefix: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      try {
        return Object.keys(sessionStorage).find((k) => k.startsWith(prefix)) ?? null;
      } catch {
        return null;
      }
    },
    () => null,
  );
}
