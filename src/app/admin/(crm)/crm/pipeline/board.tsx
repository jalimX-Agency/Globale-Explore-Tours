"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { AlertTriangle, ArrowRightLeft, CalendarDays, Users } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { euros, followUpLabel, STAGES, type BoardCard } from "@/lib/crm-types";
import { moveCard } from "../actions";
import { StageDialog } from "./stage-dialog";
import { STAGE_HUE } from "./stage-hue";

/** Follow-up of an open request; a won or lost one has nothing left to follow. */
function FollowUp({ card }: { card: BoardCard }) {
  if (card.stage === "gagne" || card.stage === "perdu") return null;
  const follow = card.next_follow_up_at ? followUpLabel(card.next_follow_up_at) : { text: "À planifier", tone: "problem" as const };
  const Icon = follow.tone === "problem" ? AlertTriangle : CalendarDays;
  return (
    <span
      className={cn(
        "ml-auto inline-flex items-center gap-1 whitespace-nowrap tabular-nums",
        follow.tone === "problem" && "font-medium text-destructive",
        follow.tone === "warn" && "font-medium text-foreground",
      )}
    >
      <Icon className="size-3" aria-hidden />
      <span className="sr-only">Relance : </span>
      {follow.text}
    </span>
  );
}

export function Board({ initial, total }: { initial: BoardCard[]; total: number }) {
  const [cards, setCards] = useState(initial);
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<{ card: BoardCard; losing: boolean } | null>(null);
  const [visible, setVisible] = useState<string>(STAGES[0].value);
  const [, startTransition] = useTransition();
  const track = useRef<HTMLDivElement>(null);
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
    // Losing a deal needs a reason, asked right here.
    if (stage === "perdu") setChoosing({ card, losing: true });
    else move(card, stage);
  }

  function move(card: BoardCard, stage: string, reason?: string) {
    const label = STAGES.find((s) => s.value === stage)!.label;
    const put = (next: Partial<BoardCard>) => setCards((cs) => cs.map((c) => (c.id === card.id ? { ...c, ...next } : c)));
    setChoosing(null);
    setError(null);
    put({ stage, stage_label: label });
    startTransition(async () => {
      let failure = "Le CRM ne répond pas. La demande est revenue à son étape.";
      try {
        const r = await moveCard(card.id, stage, reason);
        if (r.ok) {
          put(r.request); // its next possible stages are not the same any more
          toast.success(`${card.contact_name} : ${label}`);
          return;
        }
        failure = r.error;
      } catch (e) {
        unstable_rethrow(e);
      }
      put({ stage: card.stage, stage_label: card.stage_label });
      setError(failure);
    });
  }

  const column = (stage: string) => track.current?.querySelector<HTMLElement>(`[data-stage="${stage}"]`);

  function showColumn(stage: string) {
    const box = track.current;
    const el = column(stage);
    if (!box || !el) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollBy({ left: el.getBoundingClientRect().left - box.getBoundingClientRect().left, behavior: smooth ? "smooth" : "auto" });
  }

  /** Keeps the stage chips in step with the column under the thumb. */
  function onScroll() {
    const box = track.current;
    if (!box) return;
    const atEnd = box.scrollLeft + box.clientWidth >= box.scrollWidth - 4;
    const left = box.getBoundingClientRect().left;
    const near = atEnd ? STAGES[STAGES.length - 1] : STAGES.find((s) => (column(s.value)?.getBoundingClientRect().right ?? 0) > left + 60);
    if (near) setVisible(near.value);
  }

  return (
    <div className="space-y-3">
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          {error}
        </div>
      )}
      {total > cards.length && (
        <p className="text-xs text-muted-foreground">
          {cards.length} demandes affichées sur {total}.
        </p>
      )}

      <nav aria-label="Aller à une étape" className="flex flex-wrap gap-1.5 xl:hidden">
        {STAGES.map((s) => (
          <button
            key={s.value}
            type="button"
            aria-current={visible === s.value || undefined}
            onClick={() => showColumn(s.value)}
            className={cn(
              "inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2",
              visible === s.value ? "border-foreground bg-foreground text-background" : "border-line bg-card",
            )}
          >
            {s.label}
            <span className="text-xs tabular-nums opacity-70">{cards.filter((c) => c.stage === s.value).length}</span>
          </button>
        ))}
      </nav>

      <div
        ref={track}
        data-tour="liste"
        onScroll={onScroll}
        // `relative`: the hidden labels inside the cards must be clipped here, or they widen the page.
        className="relative grid snap-x auto-cols-[86%] grid-flow-col gap-3 overflow-x-auto pb-2 sm:auto-cols-[minmax(260px,1fr)] xl:grid-flow-row xl:grid-cols-6"
      >
        {STAGES.map((st) => {
          const col = cards.filter((c) => c.stage === st.value);
          const sum = col.reduce((n, c) => n + (c.budget_cents ?? 0), 0);
          const ok = canDrop(st.value);
          return (
            <section
              key={st.value}
              data-stage={st.value}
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
                "flex min-w-0 snap-start flex-col rounded-xl border border-line bg-sunken p-2 transition xl:min-h-[420px]",
                dragged && ok && "border-foreground/40",
                over === st.value && "border-foreground bg-card",
                dragged && !ok && dragged.stage !== st.value && "opacity-55"
              )}
            >
              <header className="px-1.5 pt-1 pb-2">
                <div className="flex items-center gap-2">
                  <span className={cn("size-2 rounded-full", STAGE_HUE[st.value])} aria-hidden />
                  <h2 className="eyebrow whitespace-nowrap !text-foreground xl:!tracking-[0.04em]">{st.label}</h2>
                  <span className="ml-auto rounded-full border border-line bg-card px-1.5 text-xs text-muted-foreground tabular-nums">{col.length}</span>
                </div>
                {sum > 0 && <div className="mt-0.5 pl-4 text-xs text-muted-foreground tabular-nums">{euros(sum)}</div>}
              </header>
              <div className="flex flex-1 flex-col gap-2">
                {col.length === 0 && <div className="rounded-lg border border-dashed border-border py-6 text-center text-xs text-muted-foreground">Aucune demande</div>}
                {col.map((c) => {
                  const open = c.stage !== "gagne" && c.stage !== "perdu";
                  const late = open && (!c.next_follow_up_at || followUpLabel(c.next_follow_up_at).tone === "problem");
                  const movable = c.allowed_next.length > 0;
                  return (
                    <article
                      key={c.id}
                      draggable={movable}
                      onDragStart={() => setDragId(c.id)}
                      onDragEnd={() => {
                        setDragId(null);
                        setOver(null);
                      }}
                      className={cn(
                        "rounded-lg border border-line bg-card p-3 hover:border-foreground/50",
                        movable && "lg:cursor-grab lg:active:cursor-grabbing",
                        dragId === c.id && "opacity-40",
                        late && "border-l-[3px] border-l-destructive"
                      )}
                    >
                      <Link href={`/admin/crm/prospects/${c.contact_id}`} className="block text-[13.5px] leading-snug font-medium hover:underline max-lg:-my-1 max-lg:py-2 max-lg:text-base">
                        {c.contact_name}
                      </Link>
                      <div className="mt-0.5 truncate text-xs text-muted-foreground max-lg:text-[13px]">{c.destination ?? "Destination à préciser"}</div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground max-lg:text-[13px]">
                        {c.budget_cents != null && <span className="font-medium text-foreground tabular-nums">{euros(c.budget_cents)}</span>}
                        {c.travelers_count != null && (
                          <span className="inline-flex items-center gap-1 tabular-nums" title="Voyageurs">
                            <Users className="size-3" aria-hidden />
                            {c.travelers_count}
                          </span>
                        )}
                        {c.stage === "perdu" && c.lost_reason && <span>{c.lost_reason}</span>}
                        <FollowUp card={c} />
                      </div>
                      {movable && (
                        <button
                          id={`etape-${c.id}`}
                          type="button"
                          aria-haspopup="dialog"
                          aria-label={`Changer d'étape : ${c.contact_name}`}
                          onClick={() => setChoosing({ card: c, losing: false })}
                          className="mt-2.5 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-line-strong text-[13px] font-medium outline-none hover:border-foreground hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-accent lg:h-8 lg:border-line lg:text-xs"
                        >
                          <ArrowRightLeft className="size-3.5" aria-hidden />
                          Changer d&apos;étape
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <StageDialog card={choosing?.card ?? null} losing={choosing?.losing ?? false} onClose={() => setChoosing(null)} onMove={move} />
    </div>
  );
}
