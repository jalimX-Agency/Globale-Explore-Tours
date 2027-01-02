"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { saveTours } from "@/app/admin/(crm)/crm/help-actions";
import { opensAlone, tourOf, type Tour, type TourState } from "@/lib/tours";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/admin/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type VisitModule = typeof import("./visit");
type Running = { Visit: VisitModule["Visit"]; steps: import("./visit").Found[]; mode: "welcome" | "visit" | "news"; path: string };
type Help = { tour: Tour | null; state: TourState | null; direction: boolean; start: () => void; restart: () => void; setAuto: (on: boolean) => void };

const HelpContext = createContext<Help | null>(null);

// The page before this one. Kept outside React: the CRM and the settings do not share a layout.
let before: string | null = null;

export function HelpProvider({ tours, direction, children }: { tours?: Promise<TourState | null>; direction: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const tour = tourOf(pathname);
  const [state, setState] = useState<TourState | null>(null);
  const [running, setRunning] = useState<Running | null>(null);
  const arrival = useRef<{ path: string; alone: boolean } | null>(null);

  // Only the first answer counts: what is seen afterwards is known here before the server.
  const first = useRef(tours);
  useEffect(() => {
    first.current?.then((s) => s && setState((now) => now ?? s));
  }, []);

  const seen = useCallback((t: Tour) => {
    setState((s) => s && { ...s, seen: { ...s.seen, [t.key]: t.version } });
    void saveTours({ page: t.key, version: t.version }).catch(() => null);
  }, []);

  const open = useCallback(async (t: Tour, alone: boolean) => {
    const { Visit, find } = await import("./visit");
    const known = state?.seen[t.key] ?? 0;
    const news = alone && known > 0;
    const steps = find(t.key, direction, news ? known : 0);
    if (!steps.length || window.location.pathname !== pathname) return;
    seen(t);
    setRunning({ Visit, steps, mode: news ? "news" : alone && t.auto === "always" ? "welcome" : "visit", path: pathname });
  }, [state, direction, pathname, seen]);

  // By itself: once the page is there, and only if the person has not started doing something.
  useEffect(() => {
    if (arrival.current?.path !== pathname) {
      arrival.current = { path: pathname, alone: !!tour && opensAlone(tour, before) && !window.location.search.includes("vue=") };
      before = pathname;
    }
    const here = arrival.current;
    if (!tour || !here.alone || !state?.auto || (state.seen[tour.key] ?? 0) >= tour.version) return;
    let tries = 0;
    const stop = () => { here.alone = false; clearInterval(timer); };
    const timer = setInterval(() => {
      const busy = document.querySelector("[role=dialog], [role=alertdialog], [role=menu]");
      if (busy || ++tries > 25) return stop();
      if (!document.querySelector("[data-help]") || tries < 3) return;
      stop();
      void open(tour, true);
    }, 250);
    window.addEventListener("pointerdown", stop);
    window.addEventListener("keydown", stop);
    return () => { clearInterval(timer); window.removeEventListener("pointerdown", stop); window.removeEventListener("keydown", stop); };
  }, [pathname, tour, state, open]);

  const setAuto = useCallback((on: boolean) => {
    setState((s) => s && { ...s, auto: on });
    void saveTours({ auto: on }).catch(() => null).then((saved) => {
      if (saved) return;
      setState((s) => s && { ...s, auto: !on });
      toast.error("Votre choix n'est pas enregistré. Réessayez.");
    });
  }, []);

  const restart = useCallback(() => {
    void saveTours({ reset: true }).catch(() => null).then((saved) => {
      if (!saved) return void toast.error("Le CRM n'a pas répondu. Réessayez.");
      setState(saved);
      toast.success("Toutes les visites recommencent. Chacune s'ouvrira la prochaine fois que vous irez sur sa page.");
    });
  }, []);

  const value = useMemo<Help>(() => ({ tour, state, direction, start: () => { if (tour) void open(tour, false); }, restart, setAuto }), [tour, state, direction, open, restart, setAuto]);
  const shown = running?.path === pathname ? running : null;

  return (
    <HelpContext value={value}>
      {children}
      {shown && (
        <shown.Visit
          steps={shown.steps}
          mode={shown.mode}
          name={state?.name}
          direction={direction}
          onEnd={(how) => {
            setRunning(null);
            if (how === "skipped") toast("Visite fermée. Le bouton « ? » la rouvre.");
            if (how === "never") {
              setAuto(false);
              toast("Les visites ne s'ouvriront plus seules. Le bouton « ? » reste là.", { action: { label: "Annuler", onClick: () => setAuto(true) } });
            }
          }}
        />
      )}
    </HelpContext>
  );
}

/** The "?" beside a page's title. Black until this page's visit has been seen. */
export function HelpButton({ className }: { className?: string }) {
  const help = useContext(HelpContext);
  if (!help?.tour) return null;
  const { tour, state, direction, start, restart, setAuto } = help;
  const fresh = !!state && (state.seen[tour.key] ?? 0) < tour.version;
  const item = "min-h-10 px-3 max-lg:min-h-12 max-lg:text-base";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-help
        aria-label={fresh ? "Aide sur cette page, visite pas encore vue" : "Aide sur cette page"}
        className={cn(
          // The ring is small beside a title; the area to press is 44px.
          "relative grid size-7 shrink-0 cursor-pointer place-items-center rounded-full border border-foreground font-sans text-sm leading-none font-semibold tracking-normal normal-case outline-none after:absolute after:-inset-2 focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2",
          fresh ? "bg-foreground text-background hover:bg-foreground/85" : "bg-card text-foreground hover:bg-sunken",
          className,
        )}
      >
        ?
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80 max-w-[calc(100vw-2rem)]" sideOffset={10}>
        <DropdownMenuItem className={item} onClick={start}>Revoir la visite de cette page</DropdownMenuItem>
        <DropdownMenuItem className={item} render={<a href="/admin/guide" target="_blank" rel="noreferrer" />}>{direction ? "Guide de la direction" : "Guide de l'apporteur"} (PDF)</DropdownMenuItem>
        {state && (
          <>
            <DropdownMenuItem className={item} onClick={restart}>Recommencer toutes les visites</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem className={cn(item, "pr-9")} checked={state.auto} onCheckedChange={(on) => setAuto(on)}>
              {/* The box itself: unticked, the line would not look like a choice. */}
              <span aria-hidden className="pointer-events-none absolute top-1/2 right-1.5 size-5 -translate-y-1/2 rounded-[4px] border border-foreground" />
              Visite à la première ouverture d&apos;une page
            </DropdownMenuCheckboxItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
