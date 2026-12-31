"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { Product } from "@/lib/crm-types";
import { PRODUCT_TYPES, UNITS } from "@/lib/product";
import { VAT_RATES } from "@/lib/quote";
import { saveProduct, type SavedProduct } from "@/app/admin/(crm)/crm/produits/actions";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";
import { DestinationInput } from "../destination-input";
import { cents, priceText } from "../quote/quote-lines";
import { Choice, FormDialog, type DialogProps } from "../record/form-dialog";
import { EuroInput, Row } from "../trip/dialogs";

type Draft = Omit<Product, "id">;
const EMPTY: Draft = { name: "", type: "activite", destination: null, price_cents: null, unit: "personne", vat_rate: 0 };

/** `p`: the product being changed. `start`: what is already known of a new one. */
export function ProductDialog({ p, start, onSaved, onDelete, ...props }: DialogProps & { p?: Product; start?: Partial<Draft>; onSaved: (res: SavedProduct) => void; onDelete?: () => void }) {
  const [first] = useState(() => {
    const d = { ...EMPTY, ...start, ...p };
    return { name: d.name, type: d.type, destination: d.destination ?? "", price: priceText(d.price_cents ?? 0), unit: d.unit, vat_rate: d.vat_rate };
  });
  const [v, setV] = useState(first);
  const [checked, setChecked] = useState(false);
  const [same, setSame] = useState(false);
  const price = cents(v.price);
  const wrong = { name: v.name.trim() ? undefined : "Donnez un nom à la prestation.", price: price === null || price < 0 ? "Montant illisible. Exemple : 1 450,50" : undefined };
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => { setV((x) => ({ ...x, [k]: value })); if (k === "name") setSame(false); };

  return (
    <FormDialog
      {...props}
      title={p ? "Modifier la prestation" : "Nouvelle prestation"}
      submit={p ? "Enregistrer" : "Ajouter"}
      dirty={(Object.keys(first) as (keyof typeof v)[]).some((k) => v[k] !== first[k])}
      check={() => { setChecked(true); return !wrong.name && !wrong.price; }}
      save={async () => {
        const res = await saveProduct(p?.id ?? null, { name: v.name.trim(), type: v.type, destination: v.destination.trim() || null, price_cents: price || null, unit: v.unit, vat_rate: v.vat_rate });
        setSame(!!res.duplicate);
        return res;
      }}
      onSaved={(res) => { toast.success(p ? "Prestation enregistrée." : `« ${v.name.trim()} » est dans les produits.`); onSaved(res); }}
    >
      <Row label="Nom, tel qu'il s'écrit sur le devis" error={checked ? wrong.name : undefined}>
        {(a) => <Input {...a} aria-invalid={a["aria-invalid"] || same} value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={255} autoComplete="off" autoFocus={!p} required />}
      </Row>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Row label="Type">
          {() => (
            <Select items={PRODUCT_TYPES} value={v.type} onValueChange={(x) => x && set("type", x)}>
              <SelectTrigger aria-label="Type" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{PRODUCT_TYPES.map((t) => <SelectItem key={t.value} value={t.value} className="max-lg:min-h-11">{t.label}</SelectItem>)}</SelectContent>
            </Select>
          )}
        </Row>
        <Row label="Destination (facultatif)">{() => <DestinationInput value={v.destination} onValueChange={(x) => set("destination", x)} placeholder="Toutes" />}</Row>
        <Row label="Prix de vente TTC" error={checked ? wrong.price : undefined}>
          {(a) => <EuroInput {...a} value={v.price} placeholder="À saisir dans le devis" onChange={(e) => set("price", e.target.value.replace(/[^\d.,\s]/g, ""))} />}
        </Row>
        <Row label="TVA incluse">
          {() => (
            <Select items={VAT_RATES} value={v.vat_rate} onValueChange={(x) => set("vat_rate", Number(x))}>
              <SelectTrigger aria-label="TVA incluse" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{VAT_RATES.map((r) => <SelectItem key={r.value} value={r.value} className="max-lg:min-h-11">{r.label}</SelectItem>)}</SelectContent>
            </Select>
          )}
        </Row>
      </div>
      <Choice legend="Compté" name="unit" options={UNITS} value={v.unit} onChange={(x) => set("unit", x)} />
      {p && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-muted-foreground">Les devis déjà écrits gardent leur prix.</p>
          {onDelete && <Button type="button" variant="ghost" className="-mx-3 px-3 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={onDelete}>Supprimer cette prestation</Button>}
        </div>
      )}
    </FormDialog>
  );
}
