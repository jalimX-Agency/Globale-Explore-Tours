"use client";

// Inbox layout for what clients send: the list on the left, the opened item on the right.
// On a phone the opened item takes the list's place, with a way back.
import { useRef, useState } from "react";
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
import { cn } from "@/lib/utils";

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
  children,
}: {
  items: T[];
  filters: InboxFilter<T>[];
  defaultFilter: string;
  searchPlaceholder: string;
  searchText: (item: T) => string;
  /** `tag` says where a search result lives, since a search looks past the filter. */
  row: (item: T) => { name: string; line: string; date: string; marked: boolean; tag?: string };
  onOpen?: (item: T) => void;
  emptyText: string;
  children: (item: T) => React.ReactNode;
}) {
  const [filter, setFilter] = useState(defaultFilter);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const match = filters.find((f) => f.value === filter)?.match ?? (() => true);
  const needle = query.trim().toLowerCase();
  // The opened item stays listed even once it no longer fits the filter (its status changed,
  // it was read), so it does not vanish from under the reader.
  // A search looks through everything: someone typing a name wants that person, whatever
  // filter happens to be selected.
  const shown = items.filter((item) =>
    needle ? searchText(item).toLowerCase().includes(needle) : match(item) || item.id === openId
  );
  const open = items.find((item) => item.id === openId);
  const detail = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);

  // Focus follows what was opened, so the keyboard does not have to cross the rest of the
  // list; on a phone the page also moves up to the start of the item.
  function show(item: T) {
    setOpenId(item.id);
    onOpen?.(item);
    setTimeout(() => {
      detail.current?.focus({ preventScroll: true });
      if (!window.matchMedia("(min-width: 1024px)").matches) detail.current?.scrollIntoView({ block: "start" });
    });
  }

  function back() {
    const id = openId;
    setOpenId(null);
    setTimeout(() => {
      const row = list.current?.querySelector<HTMLButtonElement>(`[data-id="${id}"]`);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "center" });
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Filtre"
          value={filter}
          onChange={(value) => {
            setFilter(value);
            setOpenId(null);
          }}
          options={filters.map((f) => ({ value: f.value, label: `${f.label} · ${items.filter(f.match).length}` }))}
        />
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
        <ul ref={list} className={cn("min-w-0 flex-1 lg:max-h-[75dvh] lg:w-[360px] lg:flex-none lg:overflow-y-auto lg:border-r lg:border-line", open && "hidden lg:block")}>
          {needle && (
            <li role="status" className="border-b border-line px-4 py-2 text-xs text-muted-foreground">
              Recherche dans tout : {shown.length} résultat{shown.length > 1 ? "s" : ""}
            </li>
          )}
          {shown.length === 0 && !needle && <li className="px-4 py-10 text-center text-sm text-muted-foreground">{emptyText}</li>}
          {shown.map((item) => {
            const r = row(item);
            return (
              <li key={item.id} className="border-b border-line">
                <button
                  type="button"
                  data-id={item.id}
                  aria-current={item.id === openId || undefined}
                  onClick={() => show(item)}
                  className={cn(
                    "flex w-full cursor-pointer gap-2.5 px-4 py-3 text-left hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:outline-none focus-visible:ring-inset",
                    item.id === openId && "bg-sunken"
                  )}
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
          tabIndex={-1}
          aria-label="Détail"
          className={cn("min-w-0 flex-1 scroll-mt-16 bg-sunken/40 p-5 focus:outline-none", !open && "hidden lg:block")}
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
            <p className="py-10 text-center text-sm text-muted-foreground">Choisissez un élément dans la liste.</p>
          )}
        </section>
      </div>
    </div>
  );
}

// wa.me needs the country code, so a number written without one gets no button.
function whatsappNumber(phone: string) {
  const compact = phone.replace(/[^\d+]/g, "");
  const international = compact.startsWith("+") ? compact.slice(1) : compact.startsWith("00") ? compact.slice(2) : "";
  return international.length >= 8 ? international : null;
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
          <a href={`mailto:${email}?subject=${encodeURIComponent(subject)}`} className={buttonVariants({ variant: "accent" })}>
            <Mail />
            Répondre par email
          </a>
        )}
        {whatsapp && (
          <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
            <MessageCircle />
            WhatsApp
          </a>
        )}
        {phone && (
          <a href={`tel:${phone}`} className={buttonVariants({ variant: "outline" })}>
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
