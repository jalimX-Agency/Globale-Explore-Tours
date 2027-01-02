"use client";

import { createContext, useContext, useRef } from "react";
import { MoreHorizontal } from "lucide-react";
import type { ContactDetail, CrmTask, QuoteSummary, TravelRequest } from "@/lib/crm-types";
import { Button } from "@/components/admin/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/admin/ui/dropdown-menu";
import type { ContactKey } from "./contact-dialog";
import type { Outcome } from "./note-dialog";
import type { PrivacyStep } from "./privacy-dialog";
import type { Act, Voyage } from "./steps";

export type Asked =
  | { kind: "note"; outcome?: Outcome; request?: number }
  | { kind: "remind" | "lost" | "sold" | "edit"; request: TravelRequest }
  | { kind: "accept" | "refuse"; quote: QuoteSummary; name: string }
  | { kind: "version"; quote: QuoteSummary }
  | { kind: "erase"; voyage: Voyage }
  | { kind: "voyage" | "quote" | "delete" | "attribute" | "tags" | "preferences" }
  | { kind: "task"; task?: CrmTask }
  | { kind: "privacy"; start?: PrivacyStep }
  | { kind: "contact"; focus?: ContactKey };

export type RecordApi = {
  c: ContactDetail;
  isAdmin: boolean;
  /** Opens a window; the focus comes back to `from`, or to what was clicked. */
  ask: (dialog: Asked, from?: HTMLElement | null) => void;
  perform: (act: Act) => void;
  /** The request whose quote is being prepared. */
  preparing: number | null;
};

export const RecordContext = createContext<RecordApi | null>(null);

export function useRecord(): RecordApi {
  const api = useContext(RecordContext);
  if (!api) throw new Error("useRecord needs a RecordContext above it");
  return api;
}

export type Item = { label: string; run: (from: HTMLElement | null) => void; danger?: boolean } | "-";

/** What is needed less often, one click away. */
export function More({ label, items }: { label: string; items: Item[] }) {
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button ref={trigger} variant="outline" size="icon" className="max-lg:size-11" aria-label={label} />}>
        <MoreHorizontal aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        {items.map((i, n) => i === "-" ? <DropdownMenuSeparator key={n} /> : (
          <DropdownMenuItem key={i.label} variant={i.danger ? "destructive" : "default"} className="min-h-9 cursor-pointer px-2.5 max-lg:min-h-11 max-lg:text-base" onClick={() => i.run(trigger.current)}>
            {i.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
