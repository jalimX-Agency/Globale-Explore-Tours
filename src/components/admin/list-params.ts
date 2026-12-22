"use client";

import { useCallback, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const KEY = "admin-list:";

/**
 * The place in a list (page, search, filters) lives in the URL, so opening a record and coming back lands
 * on the same rows. It is also remembered per list for the breadcrumb of the editors (see listHref).
 */
export function useListParams() {
  const params = useSearchParams();
  const pathname = usePathname();

  useEffect(() => {
    try {
      const search = params.toString();
      sessionStorage.setItem(KEY + pathname, search ? `?${search}` : "");
    } catch {} // storage blocked: the breadcrumb simply opens the list from the start
  }, [params, pathname]);

  /** null or "" removes the key. Reads the address bar, not the last render, so quick changes never undo each other. */
  const set = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const search = next.toString();
    window.history.replaceState(null, "", search ? `?${search}` : window.location.pathname);
  }, []);

  return { params, set };
}

/** The list's address, with the place the person left it at. Call it from an event, not while rendering. */
export function listHref(path: string) {
  try {
    return path + (sessionStorage.getItem(KEY + path) ?? "");
  } catch {
    return path;
  }
}
