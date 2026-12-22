"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DiscardDialog } from "@/components/admin/confirm-dialog";

// The browser's Navigation API, not in every TypeScript DOM library yet.
type TraverseEvent = Event & { navigationType: string; destination: { key: string; sameDocument: boolean } };
type Navigation = EventTarget & { traverseTo: (key: string) => { committed: Promise<unknown>; finished: Promise<unknown> } };

/**
 * Asks before unsaved work is lost: following a link, or going Back where the browser lets a page
 * hold it (Navigation API). Reloading or closing the tab can only show the browser's own question.
 */
export function UnsavedGuard({ dirty }: { dirty: boolean }) {
  const router = useRouter();
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const passing = useRef(false);

  useEffect(() => {
    if (!dirty) return;
    const navigation = (window as unknown as { navigation?: Navigation }).navigation;

    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!passing.current) e.preventDefault();
    };
    const click = (e: MouseEvent) => {
      if (passing.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target === "_blank" || link.getAttribute("href")?.startsWith("#")) return;
      e.preventDefault();
      e.stopPropagation();
      // Clicking again keeps what the link does itself, such as going back to the same place in a list.
      setLeave(() => () => (link.isConnected ? link.click() : router.push(link.href)));
    };
    const traverse = (event: Event) => {
      const e = event as TraverseEvent;
      if (passing.current || e.navigationType !== "traverse" || !e.cancelable || !e.destination.sameDocument) return;
      e.preventDefault();
      const { key } = e.destination;
      setLeave(() => () => {
        const result = navigation?.traverseTo(key);
        result?.committed.catch(() => {});
        result?.finished.catch(() => {});
      });
    };

    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
      navigation?.removeEventListener("navigate", traverse);
    };
  }, [dirty, router]);

  return (
    <DiscardDialog
      open={leave !== null}
      onStay={() => setLeave(null)}
      onDiscard={() => {
        passing.current = true;
        setTimeout(() => (passing.current = false), 1000);
        setLeave(null);
        leave?.();
      }}
    />
  );
}
