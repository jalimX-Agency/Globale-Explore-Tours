import { ChevronDown } from "lucide-react";
import type { HistoryEntry } from "@/lib/crm-types";
import { cn } from "@/lib/utils";

type Entry = Pick<HistoryEntry, "at" | "by" | "label"> & { id: number | string } & Partial<Omit<HistoryEntry, "id">> & { quiet?: boolean };

const ACTIONS: Record<string, string> = {
  "contact.created": "Fiche créée",
  "contact.updated": "Coordonnées modifiées",
  "contact.archived": "Fiche archivée",
  "request.created": "Nouveau voyage",
  "request.created_with_quote": "Voyage ajouté avec un devis",
  "request.updated": "Voyage ou rappel modifié",
  "request.stage": "Étape",
  "contact.restored": "Fiche restaurée",
  "contact.exported": "Copie des données préparée",
  "contact.offers_refused": "Plus d'offres",
  "contact.offers_allowed": "Offres de nouveau permises",
  "contact.erasure_asked": "Effacement demandé",
  "contact.tagged": "Étiquettes modifiées",
  "contact.preferences": "Préférences notées",
  "contact.kept": "Fiche gardée un an de plus",
};

/** Losing a trip, or getting it back, is news; the other moves are only steps. */
const titleOf = (h: Entry) =>
  h.label ?? (h.action === "request.stage" && h.to === "Perdu" ? "Voyage perdu"
    : h.action === "request.stage" && h.from === "Perdu" ? "Voyage rouvert"
      : `${ACTIONS[h.action ?? ""] ?? h.action}${h.from && h.to ? ` : ${h.from} → ${h.to}` : ""}`);

/** What happened, latest first. */
export function Timeline({ entries }: { entries: Entry[] }) {
  return (
    <ol>
      {entries.map((h) => (
        <li key={h.id} className="relative flex gap-3 pb-4 last:pb-0">
          <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", h.quiet ? "border border-line-strong" : "bg-foreground")} />
          <div className={cn("min-w-0 text-sm", h.quiet && "text-[13px] text-muted-foreground")}>
            {h.message ? (
              <details className="group">
                <summary className="flex cursor-pointer list-none items-start gap-1.5 rounded-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11 max-lg:items-center">
                  <span className="min-w-0">{h.label}</span>
                  <ChevronDown aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none max-lg:mt-0" />
                </summary>
                <p className="my-1 rounded-md bg-sunken px-2.5 py-2 break-words whitespace-pre-line">{h.message}</p>
              </details>
            ) : <p className={cn(!h.quiet && "font-medium")}>{titleOf(h)}</p>}
            {h.note && <p className="my-1 break-words whitespace-pre-line">{h.note}</p>}
            <p className="text-xs text-muted-foreground tabular-nums">
              {h.about && `${h.about} · `}{h.at ? new Date(h.at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" }) : ""}{h.by ? ` · ${h.by}` : ""}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
