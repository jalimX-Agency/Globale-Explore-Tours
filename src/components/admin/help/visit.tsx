"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Button } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";
import { STEPS, type Step } from "./steps";

export type Found = Step;
type Place = { spot: { left: number; top: number; width: number; height: number; round: boolean } | null; card: { left: number; top: number } | null };

const GAP = 14;
const EDGE = 12;
const PAD = 6;

function target(step: Step): HTMLElement | null {
  for (const selector of step.at ?? []) {
    for (const el of document.querySelectorAll<HTMLElement>(`main :is(${selector})`)) {
      const box = el.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) return el;
    }
  }
  return null;
}

/** The steps that can be shown now: a part that this person, this screen or an empty page does not have is left out. */
export function find(key: string, direction: boolean, after = 0): Found[] {
  return (STEPS[key] ?? []).filter((s) => (!s.for || (s.for === "direction") === direction) && (s.since ?? 1) > after && (!s.at || target(s)));
}

const WORDS = ["", "Un point", "Deux points", "Trois points", "Quatre points", "Cinq points", "Six points"];
/** French quotes never end up alone at the start of a line. */
const typeset = (s: string) => s.replace(/« /g, "«\u00a0").replace(/ »/g, "\u00a0»");
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Visit({ steps, mode, name, direction, onEnd }: {
  steps: Found[];
  /** welcome: the very first one, greeted. news: only what was added since. */
  mode: "welcome" | "visit" | "news";
  name?: string;
  direction: boolean;
  onEnd: (how: "done" | "skipped" | "never") => void;
}) {
  const [at, setAt] = useState(mode === "welcome" ? -1 : 0);
  const [place, setPlace] = useState<Place>({ spot: null, card: null });
  const [box, setBox] = useState<HTMLDivElement | null>(null); // the window arrives a moment after this component
  const main = useRef<HTMLButtonElement>(null);
  const step = at < 0 ? null : steps[at];
  const last = at === steps.length - 1;
  const title = step?.title ?? `Bienvenue${name ? `, ${name.split(" ")[0]}` : ""}`;
  const text = step?.text ?? `${direction ? "Cette page réunit ce que l'agence doit faire aujourd'hui." : "Cette page réunit vos clients à rappeler et vos prochains départs."} ${WORDS[steps.length] ?? `${steps.length} points`}, moins d'une minute.`;

  useLayoutEffect(() => {
    const el = step && target(step);
    if (!box) return;
    // The card is a sheet at the bottom of a phone: the page gets that much more room to scroll.
    const phone = window.innerWidth < 640;
    const ceiling = window.innerWidth < 1024 ? 56 + EDGE : EDGE;
    document.body.style.paddingBottom = phone ? `${box.offsetHeight}px` : "";

    const draw = () => {
      if (!el?.isConnected) return setPlace({ spot: null, card: null });
      const r = el.getBoundingClientRect();
      const [w, h] = [box.offsetWidth, box.offsetHeight];
      const spot = { left: r.left - PAD, top: r.top - PAD, width: r.width + 2 * PAD, height: r.height + 2 * PAD, round: el.hasAttribute("data-help") };
      if (phone) return setPlace({ spot, card: null });
      const below = spot.top + spot.height + GAP;
      const above = spot.top - GAP - h;
      const wide = document.documentElement.clientWidth;
      const at = (left: number, top: number) => setPlace({ spot, card: { left: Math.max(EDGE, Math.min(left, wide - w - EDGE)), top } });
      if (below + h <= window.innerHeight - EDGE) return at(spot.left, below);
      if (above >= EDGE) return at(spot.left, above);
      // Taller than the screen: beside it when there is room, over its end otherwise.
      const beside = Math.min(Math.max(spot.top, ceiling), window.innerHeight - h - EDGE);
      if (spot.left - GAP - w >= EDGE) return at(spot.left - GAP - w, beside);
      if (spot.left + spot.width + GAP + w <= wide - EDGE) return at(spot.left + spot.width + GAP, beside);
      at(r.right - w - EDGE, window.innerHeight - h - EDGE);
    };

    if (el) {
      const r = el.getBoundingClientRect();
      const room = window.innerHeight - ceiling - EDGE;
      const need = r.height + 2 * PAD + (phone ? 0 : GAP + box.offsetHeight);
      const top = r.top - PAD;
      let move = 0;
      if (phone || need > room) move = top - ceiling;
      else {
        // Below when it fits there, above otherwise: the whole of both must be in view.
        const end = top + need;
        const fitsAbove = top - GAP - box.offsetHeight >= ceiling && r.bottom + PAD <= window.innerHeight - EDGE;
        if (top < ceiling) move = top - ceiling;
        else if (end > window.innerHeight - EDGE && !fitsAbove) move = end - window.innerHeight + EDGE;
      }
      if (Math.abs(move) > 1) window.scrollBy({ top: move, behavior: still() ? "auto" : "smooth" });
    }
    draw();
    main.current?.focus({ preventScroll: true });
    const size = new ResizeObserver(draw);
    size.observe(box);
    if (el) size.observe(el);
    window.addEventListener("scroll", draw, true);
    window.addEventListener("resize", draw);
    return () => { size.disconnect(); window.removeEventListener("scroll", draw, true); window.removeEventListener("resize", draw); };
  }, [step, box]);

  useEffect(() => () => { document.body.style.paddingBottom = ""; }, []);

  const go = (to: number) => setAt(Math.max(mode === "welcome" ? -1 : 0, Math.min(steps.length - 1, to)));

  return (
    <Dialog.Root open modal="trap-focus" disablePointerDismissal onOpenChange={(open) => { if (!open) onEnd(last ? "done" : "skipped"); }}>
      <Dialog.Portal>
        {/* Stops the clicks, not the scrolling. The dark comes from the light spot's own outline. */}
        <div aria-hidden className={cn("fixed inset-0 z-50", !place.spot && "bg-black/70")} />
        {place.spot && (
          <div
            aria-hidden
            className={cn("pointer-events-none fixed z-50 shadow-[0_0_0_200vmax_rgb(0_0_0/0.7)]", place.spot.round ? "rounded-full" : "rounded-2xl")}
            style={{ left: place.spot.left, top: place.spot.top, width: place.spot.width, height: place.spot.height }}
          />
        )}
        <Dialog.Popup
          ref={setBox}
          initialFocus={main}
          finalFocus={() => document.querySelector<HTMLElement>("main [data-help]")}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") go(at + 1);
            if (e.key === "ArrowLeft") go(at - 1);
          }}
          className={cn(
            "fixed z-50 w-96 max-w-[calc(100vw-1.5rem)] rounded-xl bg-popover p-5 text-popover-foreground outline-none",
            "max-sm:inset-x-0 max-sm:bottom-0 max-sm:w-auto max-sm:max-w-none max-sm:rounded-b-none max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))]",
            !place.card && "sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2",
          )}
          style={place.card ? { left: place.card.left, top: place.card.top } : undefined}
        >
          <div aria-live="polite">
            {step && (mode === "news" || steps.length > 1) && (
              <p className="mb-1 text-[13px] text-muted-foreground tabular-nums">{mode === "news" ? "Nouveau sur cette page" : `${at + 1} sur ${steps.length}`}</p>
            )}
            <Dialog.Title className="font-display text-xl leading-tight font-medium text-balance">{title}</Dialog.Title>
            <Dialog.Description className="mt-2 text-[15px] leading-normal text-pretty">{typeset(text)}</Dialog.Description>
          </div>
          <div className="mt-4 flex items-center gap-2 max-sm:[&>button]:h-11">
            {!last && <Button type="button" variant="ghost" className="-ml-2 px-2" onClick={() => onEnd("skipped")}>Passer</Button>}
            {at > 0 && <Button type="button" variant="outline" className="ml-auto" onClick={() => go(at - 1)}>Précédent</Button>}
            <Button ref={main} type="button" className={cn(at <= 0 && "ml-auto")} onClick={() => (last ? onEnd("done") : go(at + 1))}>
              {at < 0 ? "Commencer" : !last ? "Suivant" : steps.length > 1 ? "Terminer" : "Compris"}
            </Button>
          </div>
          {at < 0 && (
            <button type="button" onClick={() => onEnd("never")} className="mt-4 block w-full cursor-pointer border-t border-line pt-3 text-left text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-brand-accent max-sm:min-h-12">
              Ne plus me montrer les visites
            </button>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
