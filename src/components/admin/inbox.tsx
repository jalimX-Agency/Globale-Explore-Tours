"use client";

// Inbox layout for what clients send: the list on the left, the opened item on the right.
// On a phone the opened item takes the list's place, with a way back.
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Mail, MessageCircle, Phone, Search, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/admin/ui/alert-dialog";
import { Segmented } from "@/components/admin/editor/list";
import { SelectAll, SelectionBar, SelectRow, useSelection } from "@/components/admin/crm/selection";
import { whatsappNumber } from "@/lib/crm-types";
import { cn } from "@/lib/utils";

const onComputer = () => window.matchMedia("(min-width: 1024px)").matches;

export type InboxFilter<T> = { value: string; label: string; match: (item: T) => boolean };

export function Inbox<T extends { id: string }>({
  items,
  filters,
  defaultFilter,
  searchPlaceholder,
  searchText,
  row,
  onOpen,
  emptyText,
  bulk,
  feminine,
  children,
}: {
  items: T[];
  filters: InboxFilter<T>[];
  defaultFilter: string;
  searchPlaceholder: string;
  searchText: (item: T) => string;
  /** `tag` says where a search result lives, since a search looks past the filter. */
  row: (item: T) => { name: string; line: string; date: string; marked: boolean; tag?: string };
  /** Someone chose this item (a click, or a link to it). Not called for the one shown by itself on a computer. */
  onOpen?: (item: T) => void;
  emptyText: string;
  /** What can be done with the ticked items, in the floating bar. */
  bulk: (chosen: T[], clear: () => void) => React.ReactNode;
  feminine?: boolean;
  children: (item: T) => React.ReactNode;
}) {
  const [filter, setFilter] = useState(defaultFilter);
  const [query, setQuery] = useState("");
  const match = filters.find((f) => f.value === filter)?.match ?? (() => true);
  // The chosen item is in the address, so the phone's Back button returns to the list and a link can point at it.
  const urlId = useSearchParams().get("id");
  const chosen = items.find((item) => item.id === urlId);
  // With nothing chosen, a computer shows the first item instead of an empty half; a phone shows the list.
  const [firstId, setFirstId] = useState(() => items.find(match)?.id);
  const open = chosen ?? items.find((item) => item.id === firstId) ?? items.find(match);
  const openId = open?.id;
  const pushed = useRef(false);
  const needle = query.trim().toLowerCase();
  // The opened item stays listed even once it no longer fits the filter (its status changed,
  // it was read), so it does not vanish from under the reader.
  // A search looks through everything: someone typing a name wants that person, whatever
  // filter happens to be selected.
  const shown = items.filter((item) =>
    needle ? searchText(item).toLowerCase().includes(needle) : match(item) || item.id === openId
  );
  const selection = useSelection(shown.map((item) => ({ id: Number(item.id), item })));
  const detail = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);

  // Focus follows what was opened, so the keyboard does not have to cross the rest of the
  // list; on a phone the page also moves up to the start of the item.
  function show(item: T) {
    const url = `?id=${item.id}`;
    if (onComputer()) window.history.replaceState(null, "", url); // both halves are visible: nothing to go back to
    else {
      window.history.pushState(null, "", url);
      pushed.current = true;
    }
    setTimeout(() => {
      detail.current?.focus({ preventScroll: true });
      if (!onComputer()) detail.current?.scrollIntoView({ block: "start" });
    });
  }

  function back() {
    if (pushed.current) window.history.back();
    else window.history.replaceState(null, "", window.location.pathname); // came straight here from a link
  }

  // However the item was left (our button, the phone's Back), the list is found where it was.
  const lastId = useRef(urlId);
  useEffect(() => {
    const left = lastId.current;
    lastId.current = urlId;
    if (urlId || !left) return;
    pushed.current = false;
    if (onComputer()) return;
    const timer = setTimeout(() => {
      const row = list.current?.querySelector<HTMLButtonElement>(`[data-id="${left}"]`);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "center" });
    });
    return () => clearTimeout(timer);
  }, [urlId]);

  // Told once the address has changed, not in the click: the address change would make Next drop
  // the result of a server action started there. Arriving on a link to an item counts as opening it.
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (told.current === urlId) return;
    told.current = urlId;
    if (chosen) onOpen?.(chosen);
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div data-tour="filtres" className="max-w-full">
          <Segmented
            label="Filtre"
            value={filter}
            onChange={(value) => {
              setFilter(value);
              selection.clear();
              setFirstId(items.find(filters.find((f) => f.value === value)!.match)?.id);
              if (urlId) window.history.replaceState(null, "", window.location.pathname);
            }}
            options={filters.map((f) => ({ value: f.value, label: `${f.label} · ${items.filter(f.match).length}` }))}
          />
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Rechercher"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="h-11 pl-9 lg:h-9"
          />
        </div>
      </div>

      <div className="flex overflow-hidden rounded-lg border border-line lg:min-h-[34rem]">
        <ul ref={list} data-tour="liste" className={cn("min-w-0 flex-1 lg:max-h-[75dvh] lg:w-[360px] lg:flex-none lg:overflow-y-auto lg:border-r lg:border-line", chosen && "hidden lg:block")}>
          {(needle || shown.length > 0) && (
            <li className="flex min-h-11 items-center gap-3 border-b border-line bg-sunken px-4 text-xs text-muted-foreground lg:sticky lg:top-0 lg:z-20 lg:min-h-9">
              {shown.length > 0 && <SelectAll selection={selection} />}
              {needle ? (
                <span role="status">Recherche dans tout : {shown.length} résultat{shown.length > 1 ? "s" : ""}</span>
              ) : (
                <span aria-hidden="true">Tout sélectionner</span>
              )}
            </li>
          )}
          {shown.length === 0 && !needle && <li className="px-4 py-10 text-center text-sm text-muted-foreground">{emptyText}</li>}
          {shown.map((item) => {
            const r = row(item);
            return (
              <li
                key={item.id}
                className={cn("flex items-start border-b border-line pl-4 hover:bg-sunken", item.id === openId && (chosen ? "bg-sunken" : "lg:bg-sunken"))}
              >
                <SelectRow selection={selection} id={Number(item.id)} name={r.name} className="mt-3.5" />
                <button
                  type="button"
                  data-id={item.id}
                  aria-current={item.id === openId || undefined}
                  onClick={() => show(item)}
                  className="flex min-w-0 flex-1 cursor-pointer gap-2 py-3 pr-4 pl-3 text-left focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:outline-none focus-visible:ring-inset"
                >
                  <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", r.marked && "bg-brand-accent")} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={cn("truncate text-sm", r.marked ? "font-bold" : "font-medium")}>{r.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{r.date}</span>
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {needle && r.tag && <span className="font-semibold text-foreground">{r.tag} · </span>}
                      {r.line}
                    </span>
                  </span>
                  {r.marked && <span className="sr-only">à traiter</span>}
                </button>
              </li>
            );
          })}
        </ul>
        <section
          ref={detail}
          data-tour="detail"
          tabIndex={-1}
          aria-label="Détail"
          className={cn("min-w-0 flex-1 scroll-mt-16 bg-sunken/40 p-5 focus:outline-none", !chosen && "hidden lg:block")}
        >
          {open ? (
            <div key={open.id} className="space-y-5">
              <Button type="button" variant="ghost" size="sm" className="min-h-11 lg:hidden" onClick={back}>
                <ArrowLeft />
                Retour à la liste
              </Button>
              {children(open)}
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">Rien à afficher ici.</p>
          )}
        </section>
      </div>

      {/* On a phone an opened item takes the whole page: the bar comes back with the list. */}
      <div className={chosen ? "hidden lg:contents" : "contents"}>
        <SelectionBar selection={selection} feminine={feminine}>
          {bulk(selection.chosen.map((c) => c.item), selection.clear)}
        </SelectionBar>
      </div>
    </div>
  );
}

export function ContactHeader({
  name,
  email,
  phone,
  date,
  subject,
  summary,
}: {
  name: string;
  email: string;
  phone: string;
  date: string;
  subject: string;
  /** Replaces the line under the name; email and phone then sit on the right. */
  summary?: string;
}) {
  const whatsapp = whatsappNumber(phone);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-between gap-x-6 gap-y-1">
        <div className="min-w-0">
          <h2 className="font-heading text-xl font-medium break-words uppercase">{name}</h2>
          <p className="text-sm break-words text-muted-foreground">{summary ?? [email, phone, date].filter(Boolean).join(" · ")}</p>
        </div>
        {summary && (
          <div className="min-w-0 text-sm break-words sm:text-right">
            {phone && <p>{phone}</p>}
            {email && <p>{email}</p>}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {email && (
          <a href={`mailto:${email}?subject=${encodeURIComponent(subject)}`} className={cn(buttonVariants({ variant: "accent" }), "max-lg:h-11")}>
            <Mail />
            Répondre par email
          </a>
        )}
        {whatsapp && (
          <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline" }), "max-lg:h-11")}>
            <MessageCircle />
            WhatsApp
          </a>
        )}
        {phone && (
          <a href={`tel:${phone}`} className={cn(buttonVariants({ variant: "outline" }), "max-lg:h-11")}>
            <Phone />
            Appeler
          </a>
        )}
      </div>
    </div>
  );
}

export function Facts({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((f) => (
        <div key={f.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{f.label}</dt>
          <dd className="text-sm font-semibold break-words">{f.value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DeleteButton({
  title,
  description,
  onConfirm,
}: {
  title: string;
  description: string;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button type="button" variant="link" className="text-destructive" />}>
        <Trash2 />
        Supprimer
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Annuler</AlertDialogCancel>
          <AlertDialogAction onClick={() => void confirm()} disabled={busy}>
            {busy ? "Suppression..." : "Supprimer définitivement"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
