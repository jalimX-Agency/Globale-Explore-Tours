"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { followUpLabel } from "@/lib/crm-types";
import { setTaskDone } from "@/app/admin/(crm)/crm/actions";
import { Chip } from "@/components/admin/ds/chip";
import { Button } from "@/components/admin/ui/button";
import { useRecord } from "../record/context";

/** What the team still has to do for this client. */
export function RecordTasks({ onEmptied }: { onEmptied: () => void }) {
  const { c, ask } = useRecord();
  const [gone, setGone] = useState<number[]>([]);
  const [, start] = useTransition();
  const tasks = (c.tasks ?? []).filter((t) => !gone.includes(t.id));
  const me = c.team?.find((p) => p.me)?.id;

  const mark = (id: number, done: boolean) => start(async () => {
    const show = () => setGone((g) => g.filter((x) => x !== id));
    let failure: string | null = null;
    try {
      const r = await setTaskDone(id, done);
      if (!r.ok) failure = r.error ?? "L'action n'a pas abouti.";
    } catch (e) {
      unstable_rethrow(e);
      failure = "Le CRM n'a pas répondu. Réessayez.";
    }
    if (failure) {
      if (done) show();
      toast.error(failure);
    } else if (done) toast.success("Tâche terminée.", { action: { label: "Annuler", onClick: () => mark(id, false) } });
    else show();
  });

  if (!tasks.length) return null;
  return (
    <ul aria-label="Tâches pour ce client" className="mb-4 divide-y divide-line rounded-lg border border-line bg-card px-3.5">
      {tasks.map((t, i) => {
        const due = t.due_at ? followUpLabel(t.due_at) : null;
        const who = [me && t.owner_id !== me ? `pour ${t.owner}` : null, t.by ? `demandé par ${t.by}` : null].filter(Boolean).join(", ");
        return (
          <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2">
            <div className="min-w-0">
              <button type="button" onClick={() => ask({ kind: "task", task: t })} className="cursor-pointer rounded-sm text-left text-sm font-medium break-words underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11 max-lg:text-base">{t.title}</button>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground max-lg:text-[13px]">
                {due ? <Chip tone={due.tone}>{due.text}</Chip> : "Sans date"}
                {who && <span>{who.charAt(0).toUpperCase() + who.slice(1)}</span>}
              </p>
            </div>
            <Button
              data-done
              type="button"
              size="sm"
              variant="outline"
              className="max-lg:h-11"
              aria-label={`Fait : ${t.title}`}
              onClick={(e) => {
                const all = [...(e.currentTarget.closest("ul")?.querySelectorAll<HTMLElement>("[data-done]") ?? [])];
                const next = all[i + 1] ?? all[i - 1];
                if (next) next.focus({ preventScroll: true });
                else onEmptied();
                setGone((g) => [...g, t.id]);
                mark(t.id, true);
              }}
            >
              <Check aria-hidden />Fait
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
