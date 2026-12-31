"use client";

import { useRef, useState } from "react";
import { Search } from "lucide-react";
import type { Product } from "@/lib/crm-types";
import { matches, plain, priceOf, sitePrice, typeLabel, type SiteTrip } from "@/lib/product";
import { count, money } from "@/lib/trip";
import { Button } from "@/components/admin/ui/button";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/admin/ui/dialog";
import { useSiteTrips } from "./use-site-trips";

/** What goes into a quote, wherever it comes from. */
export type Picked = { key: string; name: string; quantity: number; price_cents: number | null; vat_rate: number; /** The trip itself, not something beside it. */ stay: boolean; days: number | null };

export const fromSite = (t: SiteTrip, travelers: number): Picked => ({ key: `s${t.id}`, name: t.name, quantity: travelers, price_cents: t.price_cents, vat_rate: 0, stay: true, days: t.days });
const fromList = (p: Product, travelers: number): Picked => ({ key: `p${p.id}`, name: p.name, quantity: p.unit === "personne" ? travelers : 1, price_cents: p.price_cents, vat_rate: p.vat_rate, stay: p.type === "circuit", days: null });

/** The site sells hundreds of trips: past these, a word finds them faster than scrolling. */
const SHOWN = 30;

type Option = { pick: Picked; detail: string; price: string; destination: string | null; text: string };

export function ProductPicker({ products, destination, travelers, room, open, onClose, finalFocus, onAdd, onFree }: {
  /** Null when the CRM did not give them. */
  products: Product[] | null;
  destination: string | null;
  travelers: number;
  /** How many lines the quote can still take. */
  room: number;
  open: boolean;
  onClose: () => void;
  finalFocus: () => HTMLElement | true | false;
  onAdd: (list: Picked[]) => void;
  onFree: (name: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent showCloseButton={false} finalFocus={finalFocus} className="top-[8vh] flex max-h-[84vh] translate-y-0 flex-col gap-0 overflow-hidden p-0 motion-reduce:animate-none max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:rounded-none max-sm:border-0 sm:max-w-[620px]">
        <DialogTitle className="sr-only">Ajouter depuis les produits</DialogTitle>
        <List {...{ products, destination, travelers, room, onAdd, onFree }} />
      </DialogContent>
    </Dialog>
  );
}

function List({ products, destination, travelers, room, onAdd, onFree }: Pick<React.ComponentProps<typeof ProductPicker>, "products" | "destination" | "travelers" | "room" | "onAdd" | "onFree">) {
  const { trips, retry } = useSiteTrips();
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<Picked[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const q = text.trim();

  // What belongs to this trip comes first, then the rest by name.
  const near = (o: Option) => (destination && o.destination && plain(o.destination) === plain(destination) ? 0 : 1);
  const sorted = (list: Option[]) => list.filter((o) => !q || matches(o.text, q)).sort((a, b) => near(a) - near(b) || a.pick.name.localeCompare(b.pick.name, "fr"));
  const own = sorted((products ?? []).map((p) => ({ pick: fromList(p, travelers), destination: p.destination, detail: [typeLabel(p.type), p.destination].filter(Boolean).join(", "), price: priceOf(p), text: `${p.name} ${p.destination ?? ""} ${typeLabel(p.type)}` })));
  const allSite = sorted((trips ?? []).map((t) => ({ pick: fromSite(t, travelers), destination: t.destination, detail: `${t.destination}, ${t.duration}`, price: sitePrice(t), text: `${t.name} ${t.destination}` })));
  const site = allSite.slice(0, SHOWN);
  const none = own.length + site.length === 0 && trips !== undefined;
  const total = chosen.reduce((n, p) => n + (p.price_cents ?? 0) * p.quantity, 0);
  const unpriced = chosen.filter((p) => p.price_cents === null).length;
  const full = chosen.length > room;

  const toggle = (p: Picked) => setChosen((c) => (c.some((x) => x.key === p.key) ? c.filter((x) => x.key !== p.key) : [...c, p]));
  const add = () => { if (chosen.length && !full) onAdd(chosen); };

  function onKeyDown(e: React.KeyboardEvent) {
    const boxes = [...(root.current?.querySelectorAll<HTMLElement>("[role=checkbox]") ?? [])];
    const at = boxes.indexOf(document.activeElement as HTMLElement);
    const typing = document.activeElement?.tagName === "INPUT" && at < 0;
    if (!typing && at < 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = at + (e.key === "ArrowDown" ? 1 : -1);
      if (next < 0) root.current?.querySelector<HTMLElement>("input[type=search]")?.focus();
      else boxes[Math.min(next, boxes.length - 1)]?.focus();
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (chosen.length) add();
      else if (at >= 0) toggle([...own, ...site][at].pick);
      else if (own.length + site.length === 1) toggle((own[0] ?? site[0]).pick); // a second Enter adds it
      else boxes[0]?.focus();
    }
  }

  const group = (title: string, list: Option[]) => list.length > 0 && (
    <section aria-label={title}>
      <h3 className="eyebrow sticky top-0 z-10 bg-popover px-4 pt-3 pb-1.5">{title}</h3>
      <ul>
        {list.map(({ pick: p, detail, price }) => (
          <li key={p.key}>
            <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2 hover:bg-sunken has-focus-visible:bg-sunken has-data-checked:bg-sunken">
              <Checkbox checked={chosen.some((x) => x.key === p.key)} onCheckedChange={() => toggle(p)} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{p.name}</span>
                <span className="block text-[13px] text-muted-foreground">{detail}</span>
              </span>
              <span className={`max-w-[42%] text-right text-[13px] tabular-nums ${p.price_cents === null ? "text-muted-foreground" : ""}`}>{price}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div ref={root} className="contents" onKeyDown={onKeyDown}>
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.6} aria-hidden />
        <input autoFocus type="search" value={text} onChange={(e) => setText(e.target.value)} maxLength={100} autoComplete="off" placeholder="Assurance, transfert, Marrakech" aria-label="Chercher un produit" className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden" />
        <DialogClose render={<Button variant="ghost" className="-mr-2 max-lg:h-11" />}>Fermer</DialogClose>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2">
        {group("Prestations", own)}
        {group("Voyages du site", site)}
        {allSite.length > SHOWN && <p className="px-4 py-3 text-[13px] text-muted-foreground">Et {allSite.length - SHOWN} autres voyages. Cherchez un nom ou une destination.</p>}
        {trips === undefined && <p role="status" className="px-4 py-3 text-[13px] text-muted-foreground">Chargement des voyages du site…</p>}
        {trips === null && (
          <p role="status" className="flex flex-wrap items-center gap-x-2 px-4 py-3 text-[13px] text-muted-foreground">
            Le site ne répond pas : ses voyages ne sont pas affichés.
            <Button variant="link" className="h-auto p-0 max-lg:min-h-11" onClick={retry}>Réessayer</Button>
          </p>
        )}
        {products === null && <p role="status" className="px-4 py-3 text-[13px] text-muted-foreground">Vos prestations n&apos;ont pas répondu. Rechargez la page pour les voir.</p>}
        {none && (
          <div className="grid justify-items-center gap-3 px-4 py-10 text-center">
            <p className="font-medium">{q ? "Aucun produit ne correspond." : "Aucun produit pour l'instant."}</p>
            {q && room > 0 && <Button variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal max-lg:min-h-11" onClick={() => onFree(q)}>Ajouter « {q} » en ligne libre</Button>}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <p aria-live="polite" className="text-[13px] text-muted-foreground">
          {full ? <span className="text-destructive">{room > 0 ? `Il reste ${count(room, "ligne")} dans ce devis.` : "Ce devis a déjà 40 lignes."}</span>
            : chosen.length === 0 ? "Cochez un ou plusieurs produits"
            : <>{total > 0 && <><strong className="text-base text-foreground tabular-nums">{money(total)}</strong> pour {count(travelers, "voyageur")}</>}{unpriced > 0 && <span className="block">{count(unpriced, "prix", "prix")} à saisir ensuite</span>}</>}
        </p>
        <Button disabled={!chosen.length || full} className="shrink-0 max-lg:h-11" onClick={add}>Ajouter{chosen.length > 0 && ` ${count(chosen.length, "ligne")}`}</Button>
      </div>
    </div>
  );
}
