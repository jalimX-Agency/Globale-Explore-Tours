import { ChevronDown } from "lucide-react";
import type { HistoryEntry } from "@/lib/crm-types";

type Entry = Pick<HistoryEntry, "at" | "by" | "label"> & { id: number | string } & Partial<Omit<HistoryEntry, "id">>;

const ACTIONS: Record<string, string> = {
  "contact.created": "Fiche créée",
  "contact.updated": "Coordonnées modifiées",
  "contact.archived": "Fiche archivée",
  "request.created": "Demande ajoutée",
  "request.created_with_quote": "Voyage ajouté avec un devis",
  "request.updated": "Demande mise à jour",
  "request.stage": "Étape changée",
  "contact.restored": "Fiche restaurée",
};

/** What happened, latest first. */
export function Timeline({ entries }: { entries: Entry[] }) {
  return (
    <ol>
      {entries.map((h) => (
        <li key={h.id} className="relative flex gap-3 pb-4 last:pb-0">
          <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-foreground" />
          <div className="min-w-0 text-sm">
            {h.message ? (
              <details className="group">
                <summary className="flex cursor-pointer list-none items-start gap-1.5 rounded-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11 max-lg:items-center">
                  <span className="min-w-0">{h.label}</span>
                  <ChevronDown aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none max-lg:mt-0" />
                </summary>
                <p className="my-1 rounded-md bg-sunken px-2.5 py-2 break-words whitespace-pre-line">{h.message}</p>
              </details>
            ) : <p className="font-medium">{h.label ?? ACTIONS[h.action ?? ""] ?? h.action}{h.from && h.to ? ` : ${h.from} → ${h.to}` : ""}</p>}
            {h.note && <p className="my-1 rounded-md bg-sunken px-2 py-1.5 whitespace-pre-line">{h.note}</p>}
            <p className="text-xs text-muted-foreground tabular-nums">
              {h.at ? new Date(h.at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Casablanca" }) : ""}{h.by ? ` · ${h.by}` : ""}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
