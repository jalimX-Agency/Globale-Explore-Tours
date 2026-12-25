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
