"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={done ? `${label} copié` : `Copier ${label}`}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        window.setTimeout(() => setDone(false), 1500);
      }}
      className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-sunken hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {done ? <Check className="size-3.5 text-money" aria-hidden /> : <Copy className="size-3.5" strokeWidth={1.5} aria-hidden />}
    </button>
  );
}
