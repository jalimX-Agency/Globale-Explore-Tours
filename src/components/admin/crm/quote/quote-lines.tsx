"use client";

import { Plus, X } from "lucide-react";
import { euros, type QuoteLine } from "@/lib/crm-types";
import { VAT_RATES } from "@/lib/quote";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";

export const MAX_LINES = 40;

/** A line as it is typed: numbers stay text until they are read. */
export type LineDraft = { key: string; label: string; quantity: string; price: string; vat_rate: number };

/** "1 450,50" to 145050. Null when it cannot be read; nothing typed is zero. */
export function cents(text: string): number | null {
  const raw = text.replace(/\s/g, "").replace(",", ".");
  if (!raw) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export const priceText = (value: number) =>
  value === 0 ? "" : (value / 100).toLocaleString("fr-FR", { minimumFractionDigits: value % 100 ? 2 : 0, maximumFractionDigits: 2 }).replace(/\s/g, " ");

export const toLine = (l: LineDraft): QuoteLine => ({
  label: l.label.trim(),
  quantity: Math.max(1, Number(l.quantity) || 1),
  unit_price_cents: cents(l.price) ?? 0,
  vat_rate: l.vat_rate,
});

const digits = (text: string) => text.replace(/\D/g, "").slice(0, 3);

// Columns when there is room; on a phone each price is a small block of its own.
const ROW =
  "grid grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem] items-end gap-2 " +
  "@xl:grid-cols-[minmax(0,1fr)_3.5rem_6rem_8.25rem_6rem_2rem] @xl:items-center";
const SMALL = "mb-1 block text-xs text-muted-foreground @xl:hidden";

export function QuoteLines({ lines, onChange, onPick, onKeep, canKeep, fresh, error, errorKey }: {
  lines: LineDraft[];
  onChange: (lines: LineDraft[]) => void;
  error?: string;
  /** Opens the list of products. */
  onPick: () => void;
  /** Puts a line written by hand in the products; `canKeep` says for which it makes sense. */
  onKeep: (line: LineDraft) => void;
  canKeep: (line: LineDraft) => boolean;
  /** Lines that were just added. */
  fresh: string[];
  /** The line the error is about; the first one by default. */
  errorKey?: string;
}) {
  const set = (key: string, patch: Partial<LineDraft>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function add() {
    const key = crypto.randomUUID();
    onChange([...lines, { key, label: "", quantity: "1", price: "", vat_rate: 0 }]);
    requestAnimationFrame(() => document.getElementById(`ligne-${key}`)?.focus());
  }

  function remove(index: number) {
    const next = lines[index + 1] ?? lines[index - 1];
    onChange(lines.filter((_, i) => i !== index));
    requestAnimationFrame(() => document.getElementById(next ? `ligne-${next.key}` : "ajouter-ligne")?.focus());
  }

  return (
    <div className="@container">
      <div aria-hidden className={`${ROW} mb-1.5 hidden text-xs text-muted-foreground @xl:grid`}>
        <span>Désignation</span><span>Qté</span><span>Prix unitaire</span><span>TVA incluse</span><span className="text-right">Total</span><span />
      </div>
      <ul className="space-y-3 @xl:space-y-2">
        {lines.map((l, i) => {
          const n = i + 1;
          const wrong = error && (errorKey ? errorKey === l.key : i === 0);
          const described = wrong ? "e-lines" : undefined;
          const unread = cents(l.price) === null;
          return (
            <li key={l.key} className={cn(ROW, "max-sm:rounded-lg max-sm:border max-sm:border-line max-sm:p-3", fresh.includes(l.key) && "rounded-md bg-money/10 @xl:-mx-2 @xl:px-2 @xl:py-1.5")}>
              <Input
                id={`ligne-${l.key}`}
                aria-label={`Désignation, ligne ${n}`}
                placeholder="Ex. Vols, transfert…"
                maxLength={255}
                value={l.label}
                onChange={(e) => set(l.key, { label: e.target.value })}
                aria-invalid={!!wrong && !!errorKey && !l.label.trim() && !unread}
                aria-describedby={described}
                className="col-span-3 @xl:col-span-1"
              />
              <div className="row-start-2 @xl:row-auto">
                <span aria-hidden className={SMALL}>Qté</span>
                <Input
                  id={`quantite-${l.key}`}
                  inputMode="numeric"
                  aria-label={`Quantité, ligne ${n}`}
                  value={l.quantity}
                  onChange={(e) => set(l.key, { quantity: digits(e.target.value) })}
                  onBlur={() => Number(l.quantity) < 1 && set(l.key, { quantity: "1" })}
                  className="px-2 text-center tabular-nums"
                />
              </div>
              <div className="row-start-2 @xl:row-auto">
                <span aria-hidden className={SMALL}>Prix unitaire €</span>
                <Input
                  id={`prix-${l.key}`}
                  inputMode="decimal"
                  aria-label={`Prix unitaire en euros, ligne ${n}`}
                  value={l.price}
                  onChange={(e) => set(l.key, { price: e.target.value.replace(/[^\d.,\s-]/g, "") })}
                  onBlur={() => { const v = cents(l.price); if (v !== null) set(l.key, { price: priceText(v) }); }}
                  aria-invalid={unread || (!!wrong && !errorKey)}
                  aria-describedby={described}
                  className="px-2 text-right tabular-nums"
                />
              </div>
              <div className="col-span-2 row-start-2 min-w-0 @xl:col-span-1 @xl:row-auto">
                <span aria-hidden className={SMALL}>TVA incluse</span>
                <Select items={VAT_RATES} value={l.vat_rate} onValueChange={(v) => set(l.key, { vat_rate: Number(v) })}>
                  <SelectTrigger aria-label={`TVA incluse, ligne ${n}`} className="w-full gap-1 px-2"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {VAT_RATES.map((r) => <SelectItem key={r.value} value={r.value} className="max-lg:min-h-11">{r.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <p className="col-span-full flex justify-between text-sm font-semibold tabular-nums @xl:col-span-1 @xl:block @xl:text-right">
                <span className="font-normal text-muted-foreground @xl:sr-only">Total </span>
                {euros(toLine(l).quantity * toLine(l).unit_price_cents)}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="col-start-4 row-start-1 max-lg:size-11 @xl:col-start-auto @xl:row-auto"
                aria-label={`Retirer ${l.label.trim() || `la ligne ${n}`}`}
                title="Retirer"
                onClick={() => remove(i)}
              >
                <X aria-hidden />
              </Button>
              {canKeep(l) && (
                <Button type="button" variant="link" className="col-span-full h-auto justify-self-start p-0 text-[13px] max-lg:min-h-11" onClick={() => onKeep(l)}>
                  Garder dans les produits
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p id="e-lines" role="alert" className="mt-2 text-[13px] text-destructive">{error}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button id="ajouter-produit" type="button" variant="outline" className="max-lg:h-11" disabled={lines.length >= MAX_LINES} onClick={onPick}>
          <Plus aria-hidden />
          Ajouter depuis les produits
        </Button>
        <Button id="ajouter-ligne" type="button" variant="ghost" className="max-lg:h-11" disabled={lines.length >= MAX_LINES} onClick={add}>Ligne libre</Button>
      </div>
      {lines.length >= MAX_LINES && <p className="mt-1.5 text-[13px] text-muted-foreground">{MAX_LINES} lignes au maximum.</p>}
    </div>
  );
}
