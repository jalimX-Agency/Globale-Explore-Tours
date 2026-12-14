"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AlertTriangle, CalendarDays, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { euros, frDate, STAGES, type BoardCard } from "@/lib/crm-types";
import { moveCard } from "../actions";

// Column accent: grey while a lead is cold, blue while it is being worked, green once won.
const STAGE_HUE: Record<string, string> = {
  nouveau: "bg-foreground/20",
  a_contacter: "bg-foreground/40",
  en_discussion: "bg-foreground/65",
  devis_envoye: "bg-foreground",
  gagne: "bg-money",
  perdu: "bg-destructive/60",
};

export function Board({ initial, total }: { initial: BoardCard[]; total: number }) {
  const router = useRouter();
  const [cards, setCards] = useState(initial);
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const dragged = cards.find((c) => c.id === dragId);

  const canDrop = (stage: string) => !!dragged && dragged.allowed_next.some((n) => n.value === stage);

  function drop(stage: string) {
    const card = dragged;
    setOver(null);
    setDragId(null);
    if (!card || card.stage === stage) return;
    if (!card.allowed_next.some((n) => n.value === stage)) {
      setError(`« ${card.stage_label} » ne peut pas passer à cette étape directement.`);
      return;
    }
    // Losing a deal needs a reason: send the user to the file instead of guessing one.
    if (stage === "perdu") {
      router.push(`/admin/crm/prospects/${card.contact_id}`);
      return;
    }
    setError(null);
    const before = cards;
    setCards((cs) => cs.map((c) => (c.id === card.id ? { ...c, stage, stage_label: STAGES.find((s) => s.value === stage)!.label } : c)));
    startTransition(async () => {
      const r = await moveCard(card.id, stage);
      if (!r.ok) {
        setCards(before);
        setError(r.error);
      } else {
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-3">
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="size-4" aria-hidden />
          {error}
        </div>
      )}
      {total > cards.length && (
        <p className="text-xs text-muted-foreground">
          {cards.length} demandes affichées sur {total}.
        </p>
      )}
      <div className="grid auto-cols-[minmax(260px,1fr)] grid-flow-col gap-3 overflow-x-auto pb-2 xl:grid-flow-row xl:grid-cols-6">
        {STAGES.map((st) => {
          const col = cards.filter((c) => c.stage === st.value);
          const sum = col.reduce((n, c) => n + (c.budget_cents ?? 0), 0);
          const ok = canDrop(st.value);
          return (
            <section
              key={st.value}
              aria-label={st.label}
              onDragOver={(e) => {
                if (ok) {
                  e.preventDefault();
                  setOver(st.value);
                }
              }}
              onDragLeave={() => setOver((o) => (o === st.value ? null : o))}
              onDrop={() => drop(st.value)}
              className={cn(
                "flex min-h-[420px] flex-col rounded-md border border-line bg-sunken p-2 transition",
                dragged && ok && "border-foreground/40",
                over === st.value && "border-foreground bg-card",
                dragged && !ok && dragged.stage !== st.value && "opacity-55"
              )}
            >
              <header className="px-1.5 pt-1 pb-2">
                <div className="flex items-center gap-2">
                  <span className={cn("size-2", STAGE_HUE[st.value])} aria-hidden />
                  <h2 className="eyebrow !text-foreground">{st.label}</h2>
                  <span className="ml-auto rounded-[2px] bg-card px-1.5 text-xs text-muted-foreground tabular-nums border border-line">{col.length}</span>
                </div>
                <div className="mt-0.5 pl-4 text-xs text-muted-foreground tabular-nums">{sum > 0 ? euros(sum) : "—"}</div>
              </header>
              <div className="flex flex-1 flex-col gap-2">
                {col.length === 0 && <div className="rounded-lg border border-dashed border-border py-6 text-center text-xs text-muted-foreground">Aucune demande</div>}
                {col.map((c) => {
                  const overdue = c.next_follow_up_at && new Date(c.next_follow_up_at) < new Date() && c.stage !== "gagne" && c.stage !== "perdu";
                  const noFollowUp = !c.next_follow_up_at && c.stage !== "gagne" && c.stage !== "perdu";
                  return (
                    <article
                      key={c.id}
                      draggable
                      onDragStart={() => setDragId(c.id)}
                      onDragEnd={() => {
                        setDragId(null);
                        setOver(null);
                      }}
                      className={cn(
                        "cursor-grab rounded-[2px] border border-line bg-card p-3 hover:border-foreground/50 active:cursor-grabbing",
                        dragId === c.id && "opacity-40",
                        (overdue || noFollowUp) && "border-l-[3px] border-l-destructive"
                      )}
                    >
                      <Link href={`/admin/crm/prospects/${c.contact_id}`} className="block text-[13.5px] leading-snug font-medium hover:underline">
                        {c.contact_name}
                      </Link>
                      <div className="mt-0.5 truncate text-xs text-muted-foreground">{c.destination ?? "Destination à préciser"}</div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                        {c.budget_cents != null && <span className="font-medium text-foreground tabular-nums">{euros(c.budget_cents)}</span>}
                        {c.travelers_count != null && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Users className="size-3" aria-hidden />
                            {c.travelers_count}
                          </span>
                        )}
                        <span
                          className={cn("ml-auto inline-flex items-center gap-1 whitespace-nowrap tabular-nums", (overdue || noFollowUp) && "font-medium text-destructive")}
                          title={noFollowUp ? "Aucune relance planifiée" : overdue ? "Relance en retard" : "Prochaine relance"}
                        >
                          {(overdue || noFollowUp) && <AlertTriangle className="size-3" aria-hidden />}
                          {!overdue && !noFollowUp && <CalendarDays className="size-3" aria-hidden />}
                          {noFollowUp ? "Sans relance" : frDate(c.next_follow_up_at)}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
