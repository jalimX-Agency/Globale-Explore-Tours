"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { ArrowRight, Building2, FileText, Luggage, Plus, Search } from "lucide-react";
import { fold, GROUPS, leavePrefill, looksLikePhone, noteSeen, PREFILL, readSeen, recordHref, type SearchGroup, type SearchPage, type SearchResults, type SearchRow, type SeenRow } from "@/lib/search";
import { Chip } from "@/components/admin/ds/chip";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/admin/ui/dialog";
import { cn } from "@/lib/utils";

const NewQuoteDialog = dynamic(() => import("@/components/admin/crm/quote/new-quote").then((m) => m.NewQuoteDialog), { ssr: false });

const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent);

export function SearchButton({ icon, compact, onClick }: { icon?: boolean; compact?: boolean; onClick: (e: React.MouseEvent<HTMLElement>) => void }) {
  const mac = useSyncExternalStore(() => () => {}, isMac, () => false);
  if (icon) {
    return (
      <button type="button" aria-haspopup="dialog" aria-label="Rechercher" onClick={onClick} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-md text-white/75 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white">
        <Search className="size-5" strokeWidth={1.5} aria-hidden />
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      aria-label="Rechercher"
      title={compact ? "Rechercher (Ctrl K)" : undefined}
      onClick={onClick}
      className={cn("flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-md border border-white/20 px-2.5 text-[13px] text-white/75 outline-none hover:border-white/40 hover:text-white focus-visible:ring-2 focus-visible:ring-white", compact && "justify-center px-0")}
    >
      <Search className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
      {!compact && <>Rechercher<kbd className="ml-auto font-sans text-[11px] text-white/50">{mac ? "⌘ K" : "Ctrl K"}</kbd></>}
    </button>
  );
}

type Answer = { q: string; results?: SearchResults; seen?: SeenRow[] };
type Trouble = "down" | "session";
type Option = {
  key: string;
  href?: string;
  /** Runs before the link is followed, or alone without one. */
  run?: () => void;
  mark?: React.ReactNode;
  title: React.ReactNode;
  detail?: React.ReactNode;
  side?: React.ReactNode;
};
type Section = { title?: string; count?: number; options: Option[]; note?: string };

const ICONS: Record<Exclude<SearchGroup, "contacts">, typeof FileText> = { trips: Luggage, quotes: FileText, partners: Building2 };
const ICON = "size-4";

/** The typed words, seen in the text. */
function Marked({ text, words }: { text: string; words: string[] }) {
  const plain = fold(text);
  const [at, length] = words.map((w) => [plain.indexOf(w), w.length]).find(([i]) => i >= 0) ?? [-1, 0];
  if (at < 0) return text;
  return <>{text.slice(0, at)}<mark className="bg-brand-accent/15 text-inherit">{text.slice(at, at + length)}</mark>{text.slice(at + length)}</>;
}

function record(group: SearchGroup, r: SearchRow, words: string[]): Option {
  const Icon = group === "contacts" ? null : ICONS[group];
  return {
    key: `${group}${r.id}`,
    href: recordHref(group, r.id),
    mark: Icon ? <Icon className={ICON} strokeWidth={1.5} aria-hidden /> : r.title.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase(),
    title: <Marked text={r.title} words={words} />,
    detail: <>{r.traveler && <>Voyageur : <Marked text={r.traveler} words={words} />. </>}<Marked text={r.detail} words={words} /></>,
    side: r.archived ? <Chip tone="warn">{r.side}</Chip> : r.side,
  };
}

export function GlobalSearch({ open, onOpenChange, opener, admin, who, pages }: { open: boolean; onOpenChange: (open: boolean) => void; /** Where the keyboard was, and goes back to. */ opener: React.RefObject<HTMLElement | null>; admin: boolean; who: string; pages: SearchPage[] }) {
  const pathname = usePathname();
  const [quoting, setQuoting] = useState(false);
  const went = useRef(false);

  useEffect(() => noteSeen(who, pathname), [who, pathname]);

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.defaultPrevented) return;
      e.preventDefault(); // the browser's own search bar
      // Another window is open: what is being typed there comes first.
      if (!open && document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      if (!open) opener.current = document.activeElement as HTMLElement;
      onOpenChange(!open);
    };
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, [open, onOpenChange, opener]);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          finalFocus={() => (went.current ? false : (opener.current ?? true))}
          className="top-[12vh] flex max-h-[76vh] translate-y-0 flex-col gap-0 overflow-hidden p-0 motion-reduce:animate-none max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:rounded-none max-sm:border-0 sm:max-w-[640px]"
        >
          <DialogTitle className="sr-only">Rechercher</DialogTitle>
          <Finder
            admin={admin}
            who={who}
            pages={pages}
            onLeave={() => { went.current = true; onOpenChange(false); }}
            onOpen={() => { went.current = false; }}
            onQuote={() => { onOpenChange(false); setQuoting(true); }}
          />
        </DialogContent>
      </Dialog>
      {quoting && <NewQuoteDialog open onClose={() => setQuoting(false)} opener={opener} />}
    </>
  );
}

function Finder({ admin, who, pages, onLeave, onOpen, onQuote }: { admin: boolean; who: string; pages: SearchPage[]; onLeave: () => void; onOpen: () => void; onQuote: () => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [current, setCurrent] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const entered = useRef(false); // Enter was pressed before the answer to what is typed

  const q = text.trim().replace(/\s+/g, " ");
  const short = q.length === 1;

  const opened = useRef(onOpen);
  useEffect(() => opened.current(), []);

  useEffect(() => {
    if (short) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/admin/crm/recherche", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(q ? { q } : { seen: readSeen(who).join(",") }),
          redirect: "manual",
          signal: stop.signal,
        });
        if (res.type === "opaqueredirect") return setTrouble("session");
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (stop.signal.aborted) return;
        flushSync(() => { setTrouble(null); setCurrent(0); setAnswer(q ? { q, results: data } : { q, seen: data.seen }); });
        // Entered too early: open the one client this can be, or the only thing found. Never a guess among several.
        if (entered.current && q) {
          const found = list.current?.querySelectorAll<HTMLElement>("[data-found]") ?? [];
          if (data.contacts.total === 1 || found.length === 1) found[0]?.click();
        }
      } catch {
        if (!stop.signal.aborted) setTrouble("down");
      }
      entered.current = false;
    }, q ? 160 : 0);
    return () => { stop.abort(); clearTimeout(timer); };
  }, [q, short, who, attempt]);

  const fresh = answer?.q === q;
  const words = fold(q).split(" ").filter(Boolean);
  const phone = looksLikePhone(q);
  const sections: Section[] = [];
  const nobody = !!q && !short && fresh && !!answer?.results && GROUPS.every((g) => answer.results![g.key].rows.length === 0);
  const matching = q && !short ? pages.filter((p) => words.every((w) => fold(`${p.label} ${p.words}`).split(/[\s'&]+/).some((x) => x.startsWith(w)))) : [];

  if (!q) {
    if (answer?.seen?.length) sections.push({ title: "Vus récemment", options: answer.seen.slice(0, 5).map((r) => record(r.group, r, [])) });
    sections.push({
      title: "Créer",
      options: [
        { key: "new", href: "/admin/crm/prospects/new", mark: <Plus className={ICON} aria-hidden />, title: "Nouveau prospect" },
        { key: "quote", run: onQuote, mark: <Plus className={ICON} aria-hidden />, title: "Nouveau devis" },
      ],
    });
  } else if (!short) {
    if (answer?.results) {
      for (const g of GROUPS) {
        const { total, rows } = answer.results[g.key];
        if (rows.length === 0) continue;
        const options = rows.map((r) => record(g.key, r, phone ? [] : words));
        const more = total > rows.length;
        const listed = g.key === "contacts" ? answer.results.contacts.listed : total;
        const linked = more && (g.key === "contacts" ? listed > rows.length : g.key === "trips");
        if (linked) {
          options.push({
            key: `all-${g.key}`,
            href: `${g.path}?${new URLSearchParams({ filter: "tous", q: answer.q })}`,
            mark: <ArrowRight className={ICON} aria-hidden />,
            title: g.key === "contacts" ? `Voir les ${listed} clients dans la liste` : `Voir les ${listed} dossiers dans la liste`,
          });
        }
        sections.push({ title: g.title, count: total, options, note: more && !linked ? `Les ${rows.length} premiers. Ajoutez un mot pour trouver les autres.` : undefined });
      }
    }
    if (matching.length) {
      sections.push({ title: "Pages", options: matching.slice(0, 6).map((p) => ({ key: p.href, href: p.href, mark: <ArrowRight className={ICON} aria-hidden />, title: <Marked text={p.label} words={words} /> })) });
    }
    if (nobody && !matching.length) {
      const mail = q.includes("@");
      sections.push({
        options: [
          {
            key: "create",
            href: "/admin/crm/prospects/new",
            run: () => { leavePrefill(q); window.dispatchEvent(new Event(PREFILL)); },
            mark: <Plus className={ICON} aria-hidden />,
            title: "Créer un prospect",
            detail: `${phone ? "Avec le numéro" : mail ? "Avec l'email" : "Au nom de"} ${q}`,
          },
          ...(admin ? [{ key: "gone", href: "/admin/reglages/journal?type=suppressions&jours=365", mark: <ArrowRight className={ICON} aria-hidden />, title: "Voir les suppressions", detail: "La fiche a peut-être été supprimée" }] : []),
        ],
      });
    }
  }

  const options = sections.flatMap((s) => s.options);
  const at = Math.min(current, options.length - 1);
  const shown = trouble || short ? [] : sections;
  const count = options.length;

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [at]);

  function keys(e: React.KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (count) setCurrent((at + (e.key === "ArrowDown" ? 1 : -1) + count) % count);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (q && !fresh) { entered.current = true; return; }
      const chosen = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if ((e.ctrlKey || e.metaKey) && chosen instanceof HTMLAnchorElement) window.open(chosen.href, "_blank", "noopener");
      else chosen?.click();
    }
  }

  let n = -1;
  return (
    <>
      <div className="flex items-center gap-3 border-b border-line pr-2 pl-4">
        <Search className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden />
        {/* type="text": in a search field, Escape empties it instead of closing the window. */}
        <input
          ref={input}
          type="text"
          autoFocus
          role="combobox"
          aria-expanded={shown.length > 0}
          aria-controls="search-results"
          aria-activedescendant={shown.length && at >= 0 ? `search-${at}` : undefined}
          aria-label="Rechercher"
          placeholder="Nom, téléphone, référence"
          value={text}
          maxLength={100}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          onChange={(e) => { entered.current = false; setText(e.target.value); setCurrent(0); }}
          onKeyDown={keys}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <DialogClose render={<Button variant="ghost" className="max-lg:h-11" />}>Fermer</DialogClose>
      </div>

      <p role="status" className="sr-only">{q && !short && fresh && !trouble ? (nobody && !matching.length ? "Aucun résultat" : `${options.length} résultat${options.length > 1 ? "s" : ""}`) : ""}</p>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain sm:min-h-72">
        {trouble ? (
          <div role="alert" className="grid justify-items-center gap-1 px-6 py-14 text-center">
            <p className="font-medium">{trouble === "down" ? "Le CRM ne répond pas." : "Votre session est terminée."}</p>
            <p className="text-muted-foreground">{trouble === "down" ? "Ce n'est pas votre recherche. Réessayez dans un moment." : "Reconnectez-vous pour continuer."}</p>
            {trouble === "down"
              ? <Button variant="outline" className="mt-3 max-lg:h-11" onClick={() => { setTrouble(null); setAttempt((x) => x + 1); input.current?.focus(); }}>Réessayer</Button>
              : <Button variant="outline" className="mt-3 max-lg:h-11" onClick={() => router.push("/admin/login")}>Se connecter</Button>}
          </div>
        ) : short ? (
          <p className="px-6 py-14 text-center text-muted-foreground">Encore une lettre.</p>
        ) : (
          <>
            {nobody && !matching.length && (
              <div className="px-6 pt-10 pb-5 text-center">
                <p className="font-medium break-words">Rien pour « {q} »</p>
                <p className="mt-1 text-muted-foreground text-pretty">
                  {phone
                    ? `Ce numéro n'est dans aucune fiche${admin ? "." : " parmi vos clients."}`
                    : admin ? "Vérifiez l'orthographe, ou essayez le téléphone, l'email ou la référence."
                      : "La recherche porte sur vos clients. Pour un autre, demandez à l'agence."}
                </p>
              </div>
            )}
            {!!q && !answer?.results && !matching.length && <p className="px-6 py-14 text-center text-muted-foreground">Recherche…</p>}
            <div ref={list} id="search-results" role="listbox" aria-label="Résultats" aria-busy={!fresh} className="p-2">
              {shown.map((s, i) => (
                <div key={s.title ?? i} role="group" aria-labelledby={s.title ? `search-group-${i}` : undefined} className="pb-1.5">
                  {s.title && (
                    <p id={`search-group-${i}`} className="eyebrow flex justify-between gap-2 px-2.5 pt-2.5 pb-1.5">
                      {s.title}{s.count !== undefined && <span className="tabular-nums">{s.count}</span>}
                    </p>
                  )}
                  {s.options.map((o) => {
                    n += 1;
                    const mine = n;
                    const props = {
                      id: `search-${mine}`,
                      role: "option" as const,
                      "aria-selected": mine === at,
                      "data-found": /^((contacts|trips|quotes|partners)\d|\/admin)/.test(o.key) || undefined,
                      tabIndex: -1,
                      onMouseMove: () => mine !== at && setCurrent(mine),
                      className: cn("flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5 text-left outline-none", mine === at && "bg-sunken"),
                    };
                    const body = (
                      <>
                        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full border border-line text-[11px] font-semibold text-muted-foreground">{o.mark}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{o.title}</span>
                          {o.detail && <span className="block truncate text-[13px] text-muted-foreground">{o.detail}</span>}
                        </span>
                        {o.side && <span className="max-w-[38%] shrink-0 truncate text-[13px] text-muted-foreground">{o.side}</span>}
                      </>
                    );
                    return o.href ? (
                      <Link
                        key={o.key}
                        {...props}
                        href={o.href}
                        prefetch={false}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey) return; // another tab: the search stays
                          o.run?.();
                          onLeave();
                        }}
                      >
                        {body}
                      </Link>
                    ) : <button key={o.key} type="button" {...props} onClick={o.run}>{body}</button>;
                  })}
                  {s.note && <p className="px-2.5 py-2 text-[13px] text-muted-foreground">{s.note}</p>}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <p aria-hidden className="flex gap-5 border-t border-line bg-sunken/60 px-4 py-2.5 text-xs text-muted-foreground max-lg:hidden">
        <span>↑ ↓ choisir</span><span>Entrée ouvrir</span><span>Ctrl Entrée nouvel onglet</span>
      </p>
    </>
  );
}
