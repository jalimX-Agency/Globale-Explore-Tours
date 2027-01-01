"use client";

import { useState } from "react";
import { PencilLine } from "lucide-react";
import type { HistoryEntry } from "@/lib/crm-types";
import { useKept } from "@/lib/session-store";
import { cn } from "@/lib/utils";
import { RecordDraftNote } from "../compose/compose";
import { Timeline } from "../timeline";
import { useRecord } from "./context";
import { RecordTasks } from "../task/record-tasks";
import { noteKey } from "./note-dialog";

/** Written by the CRM itself: useful to check something, never to know the client. */
const QUIET = new Set(["request.stage", "request.updated", "contact.updated", "contact.created", "contact.archived", "contact.restored", "contact.attributed", "contact.exported", "contact.offers_refused", "contact.offers_allowed", "contact.erasure_asked", "contact.kept", "contact.tagged", "contact.preferences", "contact.passports_purged", "document.added", "document.removed", "document.restored", "document.returned", "document.passport_viewed"]);
export const isQuiet = (h: HistoryEntry) => QUIET.has(h.action) && h.to !== "Perdu" && h.from !== "Perdu";

const FIRST = 8;
const LINK = "cursor-pointer rounded-sm text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11";

/** What was said with the client, and the one place to add to it. */
export function Follow({ several, onTasksDone }: { several: boolean; onTasksDone: () => void }) {
  const { c, ask } = useRecord();
  const draft = useKept(noteKey(c.id)) !== null;
  const [all, setAll] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const hidden = c.history.filter(isQuiet).length;
  const entries = c.history.filter((h) => quiet || !isQuiet(h));
  const shown = all ? entries : entries.slice(0, FIRST);

  return (
    <>
      <RecordTasks onEmptied={onTasksDone} />
      {!c.archived && (
        <>
          <button
            type="button"
            onClick={() => ask({ kind: "note" })}
            className={cn("mb-4 flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-line-strong bg-card px-3.5 text-left text-sm outline-none hover:border-foreground focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2 max-lg:h-12", draft ? "font-medium" : "text-muted-foreground")}
          >
            <PencilLine aria-hidden className="size-4 shrink-0" />
            <span className="truncate">{draft ? "Reprendre votre note…" : "Noter un appel, un message, une info…"}</span>
          </button>
          <RecordDraftNote className="mb-3" />
        </>
      )}
      {shown.length > 0
        ? <Timeline entries={shown.map((h) => ({ ...h, about: several ? h.about : null, quiet: isQuiet(h) }))} />
        : <p className="text-sm text-muted-foreground">{c.archived ? "Rien de noté." : "Rien pour l'instant. Votre premier échange apparaîtra ici."}</p>}
      <div className="mt-3 flex flex-col items-start gap-1.5 empty:hidden">
        {entries.length > FIRST && <button type="button" className={LINK} aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Réduire" : `Voir tout le suivi (${entries.length})`}</button>}
        {hidden > 0 && <button type="button" className={LINK} aria-pressed={quiet} onClick={() => setQuiet(!quiet)}>{quiet ? "Masquer les étapes et modifications" : `Voir aussi les étapes et modifications (${hidden})`}</button>}
      </div>
    </>
  );
}
