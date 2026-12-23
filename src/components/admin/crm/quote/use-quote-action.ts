"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import type { QuoteDetail } from "@/lib/crm-types";

const FAILED = "Le CRM n'a pas répondu. Réessayez.";

/** Runs one quote action at a time and keeps what went wrong next to the button that asked for it. */
export function useQuoteAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(work: () => Promise<{ quote?: QuoteDetail; error?: string }>, done?: (quote: QuoteDetail) => void) {
    if (pending) return;
    setError(null);
    start(async () => {
      try {
        const res = await work();
        if (res?.error) setError(res.error);
        else if (res?.quote) done?.(res.quote);
      } catch (e) {
        unstable_rethrow(e); // opening a new quote ends with a redirect
        setError(FAILED);
      }
    });
  }

  return { run, pending, error, setError };
}
