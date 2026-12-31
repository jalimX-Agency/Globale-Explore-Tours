"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import type { Product } from "@/lib/crm-types";
import { PRODUCT_TYPES, priceOf, sitePrice, typeLabel, type SiteTrip } from "@/lib/product";
import { DataTable } from "@/components/admin/data-table";
import { useListParams } from "@/components/admin/list-params";
import { PageHeader } from "@/components/admin/page-header";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { ProductDialog } from "./product-dialog";
import { useDeleteProducts } from "./use-products";
import { useSiteTrips } from "./use-site-trips";

const NewQuoteDialog = dynamic(() => import("../quote/new-quote").then((m) => m.NewQuoteDialog), { ssr: false });

type Row = Omit<Product, "id"> & { id: string; key: number };
type Asked = { n: number; open: boolean; p?: Product; name?: string };

/** The visible button of a row, for the keyboard to come back to once its window closes. */
const rowOf = (id: string | number) => [...document.querySelectorAll<HTMLElement>(`[data-row="${id}"]`)].find((b) => b.offsetParent);
const rowButton = (id: string | number) => rowOf(id) ?? true;

export function ProductTable({ products, admin }: { products: Product[]; admin: boolean }) {
  const { params, set } = useListParams();
  const site = params.get("vue") === "site";
  const { trips, retry } = useSiteTrips();
  const [asked, setAsked] = useState<Asked>({ n: 0, open: false });
  const opener = useRef<() => HTMLElement | true>(() => true);
  const { remove, pending } = useDeleteProducts();
  const type = params.get("type");

  // A new row is drawn after its window has closed: go to it then, on whatever page it landed.
  const [born, setBorn] = useState<number | null>(null);
  useEffect(() => {
    const at = products.findIndex((p) => p.id === born);
    if (at < 0) return;
    const page = Math.floor(at / (Number(params.get("size")) || 25)) + 1;
    if (page > 1) set({ page: String(page) });
    const timer = setTimeout(() => {
      const row = rowOf(born!);
      row?.scrollIntoView({ block: "center" });
      row?.focus({ preventScroll: true });
      setBorn(null);
    }, 250);
    return () => clearTimeout(timer);
  }, [born, products]); // eslint-disable-line react-hooks/exhaustive-deps -- once per new product, not on every change of the address

  const add = (name = "") => (e: React.MouseEvent<HTMLElement>) => {
    const b = e.currentTarget;
    opener.current = () => (b.isConnected ? b : true);
    setAsked((x) => ({ n: x.n + 1, open: true, name }));
  };
  const edit = (r: Row) => {
    opener.current = () => rowButton(r.id);
    setAsked((x) => ({ n: x.n + 1, open: true, p: products.find((p) => p.id === r.key) }));
  };
  const close = () => setAsked((x) => ({ ...x, open: false }));

  return (
    <div className="space-y-4">
      <PageHeader title="Produits" action={admin && !site && <Button variant="accent" className="max-lg:h-11 max-sm:w-full" onClick={add()}><Plus aria-hidden />Nouvelle prestation</Button>} />
      <div role="group" aria-label="Produits affichés" className="flex flex-wrap gap-1.5">
        {([["", "Prestations", products.length], ["site", "Voyages du site", trips?.length]] as const).map(([key, label, n]) => {
          const on = site === (key === "site");
          return (
            <button key={key} type="button" aria-pressed={on} onClick={() => set({ vue: key, q: null, type: null, page: null })}
              className={cn("inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border px-3 text-[13px] whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2 focus-visible:outline-none max-lg:h-11",
                on ? "border-foreground bg-foreground font-medium text-background" : "border-line bg-card text-muted-foreground hover:bg-sunken hover:text-foreground")}>
              {label}{n !== undefined && <span className="text-xs tabular-nums">{n}</span>}
            </button>
          );
        })}
      </div>

      {site ? <SiteTrips trips={trips} retry={retry} admin={admin} /> : products.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center">
          <p className="font-medium">Aucune prestation pour l&apos;instant.</p>
          <p className="mt-1 text-sm text-muted-foreground">{admin ? "Ajoutez ce que vous vendez souvent : assurance, transfert, nuit en plus. Un clic suffira ensuite dans un devis." : "Les administrateurs ajoutent ici ce que l'agence vend souvent."}</p>
        </div>
      ) : (
        <DataTable
          key="own"
          data={products.filter((p) => !type || p.type === type).map((p): Row => ({ ...p, id: String(p.id), key: p.id }))}
          noun={["prestation", "prestations"]}
          feminine
          searchPlaceholder="Nom ou destination"
          getSearchText={(p) => `${p.name} ${p.destination ?? ""} ${typeLabel(p.type)}`}
          onRowClick={admin ? edit : undefined}
          filters={[{ key: "type", label: "Type", all: "Tous les types", options: PRODUCT_TYPES }]}
          pageSizeOptions={[25, 50]}
          onNoMatch={admin ? (q) => <Button variant="link" className="max-lg:h-11" onClick={add(q)}>Créer « {q} »</Button> : undefined}
          columns={[
            { header: "Prestation", cell: (p) => <span className="font-medium">{p.name}</span> },
            { header: "Type", cell: (p) => typeLabel(p.type) },
            { header: "Destination", cell: (p) => p.destination ?? <span className="text-muted-foreground">Toutes</span> },
            { header: "Prix de vente", cell: (p) => <Price text={priceOf(p)} known={p.price_cents !== null} />, className: "tabular-nums" },
          ]}
          card={(p) => ({ title: p.name, meta: <>{[typeLabel(p.type), p.destination].filter(Boolean).join(", ")}<span className="block tabular-nums"><Price text={priceOf(p)} known={p.price_cents !== null} /></span></> })}
          bulk={admin ? (chosen, clear) => <Button size="sm" variant="destructive" disabled={pending} onClick={() => { remove(chosen.map((p) => ({ id: p.key, name: p.name }))); clear(); }}>Supprimer</Button> : undefined}
        />
      )}

      <ProductDialog
        key={asked.n}
        p={asked.p}
        start={{ name: asked.name ?? "" }}
        open={asked.open}
        onClose={close}
        finalFocus={() => opener.current()}
        onSaved={(res) => {
          // What was just added must be on the screen: a search or a type could hide it.
          if (!asked.p) { set({ q: null, type: null, page: null }); setBorn(res.product!.id); }
          close();
        }}
        onDelete={() => { opener.current = () => true; close(); remove([asked.p!]); }}
      />
    </div>
  );
}

const Price = ({ text, known }: { text: string; known: boolean }) => (known ? <span className="text-foreground">{text}</span> : <span className="text-muted-foreground">{text}</span>);

/** The website's trips, as visitors see them: chosen here for a quote, changed on the site. */
function SiteTrips({ trips, retry, admin }: { trips: SiteTrip[] | null | undefined; retry: () => void; admin: boolean }) {
  const [shown, setShown] = useState<{ trip: SiteTrip; open: boolean } | null>(null);
  const [quoting, setQuoting] = useState<SiteTrip | null>(null);
  const back = useRef<HTMLElement | null>(null);

  if (trips === undefined) return <div role="status" aria-label="Chargement des voyages du site" className="h-64 animate-pulse rounded-xl border border-line bg-card motion-reduce:animate-none" />;
  if (trips === null) {
    return (
      <div className="grid justify-items-center gap-1 rounded-xl border border-line bg-card px-6 py-14 text-center">
        <p role="alert" className="font-medium">Le site ne répond pas.</p>
        <p className="text-sm text-muted-foreground">Vos prestations restent disponibles.</p>
        <Button variant="outline" className="mt-3 max-lg:h-11" onClick={retry}>Réessayer</Button>
      </div>
    );
  }
  return (
    <>
      <DataTable
        key="site"
        data={trips}
        noun={["voyage", "voyages"]}
        searchPlaceholder="Nom ou destination"
        getSearchText={(t) => `${t.name} ${t.destination}`}
        onRowClick={(t) => setShown({ trip: t, open: true })}
        pageSizeOptions={[25, 50]}
        none="Aucun voyage sur le site."
        columns={[
          { header: "Voyage", cell: (t) => <span className="font-medium">{t.name}</span> },
          { header: "Destination", cell: (t) => t.destination },
          { header: "Durée", cell: (t) => t.duration, className: "tabular-nums" },
          { header: "Prix du site", cell: (t) => <Price text={sitePrice(t)} known={t.price_cents !== null} />, className: "tabular-nums" },
        ]}
        card={(t) => ({ title: t.name, meta: <>{t.destination}, {t.duration}<span className="block tabular-nums"><Price text={sitePrice(t)} known={t.price_cents !== null} /></span></> })}
      />
      {shown && (
        <Dialog open={shown.open} onOpenChange={(o) => !o && setShown({ ...shown, open: false })}>
          <DialogContent finalFocus={() => rowButton(shown.trip.id)} className={cn(phoneSheet, "sm:max-w-md")}>
            <DialogTitle className="pr-10">{shown.trip.name}</DialogTitle>
            <DialogDescription>{shown.trip.destination}, {shown.trip.duration}</DialogDescription>
            <dl className="divide-y divide-line rounded-lg border border-line text-sm">
              {[["Prix du site", sitePrice(shown.trip)], ["Vols depuis la France", "Non compris"]].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 px-3 py-2.5"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium tabular-nums">{v}</dd></div>
              ))}
            </dl>
            <DialogFooter className="max-sm:[&>*]:h-11">
              {admin && <Link href={`/admin/tours/${shown.trip.id}`} className={buttonVariants({ variant: "ghost" })}>Modifier sur le site</Link>}
              <Button autoFocus onClick={() => { back.current = rowButton(shown.trip.id) as HTMLElement; setShown({ ...shown, open: false }); setQuoting(shown.trip); }}>Préparer un devis</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {quoting && <NewQuoteDialog open onClose={() => setQuoting(null)} opener={back} trip={quoting} />}
    </>
  );
}
