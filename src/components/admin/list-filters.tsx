"use client";

import { useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/admin/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";
import { fieldBase } from "@/components/admin/ui/field";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";

export type ListFilter = {
  /** Its name in the URL. */
  key: string;
  label: string;
  options: { value: string; label: string }[];
  /** What the control says when nothing is chosen: "Tous les thèmes". */
  all: string;
  width?: string;
};
export type ListSort = { options: { value: string; label: string }[]; fallback: string };
export type ListToggle = { key: string; label: string };

type Props = {
  filters: ListFilter[];
  toggles?: ListToggle[];
  sort?: ListSort;
  params: { get: (key: string) => string | null };
  onChange: (patch: Record<string, string | null>) => void;
};

/** The option chosen in the URL, or undefined: a value that no longer exists counts as no filter. */
export function chosen(filter: Pick<ListFilter, "key" | "options">, params: Props["params"]) {
  const v = params.get(filter.key);
  return filter.options.find((o) => o.value === v);
}

export function activeFilters({ filters, toggles = [], params }: Pick<Props, "filters" | "toggles" | "params">) {
  return [
    ...filters.flatMap((f) => {
      const o = chosen(f, params);
      return o ? [{ key: f.key, label: o.label, name: f.label }] : [];
    }),
    ...toggles.filter((t) => params.get(t.key) === "1").map((t) => ({ key: t.key, label: t.label, name: t.label })),
  ];
}

/** Wide screens: every filter in the toolbar. */
export function InlineFilters({ filters, toggles = [], sort, params, onChange }: Props) {
  return (
    <div className="hidden flex-wrap items-center gap-2 md:flex">
      {filters.map((f) => (
        <Select
          key={f.key}
          value={chosen(f, params)?.value ?? "all"}
          onValueChange={(v) => onChange({ [f.key]: v === "all" ? null : v })}
          items={{ all: f.all, ...Object.fromEntries(f.options.map((o) => [o.value, o.label])) }}
        >
          <SelectTrigger size="sm" className={f.width ?? "w-44"} aria-label={f.label}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{f.all}</SelectItem>
            {f.options.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      {toggles.map((t) => (
        <label key={t.key} className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Checkbox checked={params.get(t.key) === "1"} onCheckedChange={(c) => onChange({ [t.key]: c === true ? "1" : null })} />
          {t.label}
        </label>
      ))}
      {sort && (
        <Select
          value={chosen({ key: "sort", options: sort.options }, params)?.value ?? sort.fallback}
          onValueChange={(v) => onChange({ sort: v === sort.fallback ? null : v })}
          items={Object.fromEntries(sort.options.map((o) => [o.value, `Trier par : ${o.label}`]))}
        >
          <SelectTrigger size="sm" className="w-52" aria-label="Trier par">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sort.options.map((o) => (
              <SelectItem key={o.value} value={o.value}>Trier par : {o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

const FIELD = cn(fieldBase, "h-11 text-base");

/** Phones: one button that opens every filter in a sheet. Each choice applies at once; the last button says how many rows are left. */
export function FilterSheet({ filters, toggles = [], sort, params, onChange, onClear, result }: Props & { onClear: () => void; result: string }) {
  const [open, setOpen] = useState(false);
  const count = activeFilters({ filters, toggles, params }).length;

  return (
    <>
      <Button type="button" variant="outline" className="h-11 md:hidden" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <SlidersHorizontal aria-hidden />
        Filtres{count > 0 && ` · ${count}`}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={cn("max-h-[90dvh] overflow-y-auto", phoneSheet)}>
          <DialogTitle>Filtres</DialogTitle>
          <div className="space-y-3">
            {filters.map((f) => (
              <label key={f.key} className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium">{f.label}</span>
                <select className={FIELD} value={chosen(f, params)?.value ?? ""} onChange={(e) => onChange({ [f.key]: e.target.value })}>
                  <option value="">{f.all}</option>
                  {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
            ))}
            {sort && (
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium">Trier par</span>
                <select
                  className={FIELD}
                  value={chosen({ key: "sort", options: sort.options }, params)?.value ?? sort.fallback}
                  onChange={(e) => onChange({ sort: e.target.value === sort.fallback ? null : e.target.value })}
                >
                  {sort.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
            )}
            {toggles.map((t) => (
              <label key={t.key} className="flex min-h-11 items-center gap-2.5 text-[15px]">
                <Checkbox className="size-5" checked={params.get(t.key) === "1"} onCheckedChange={(c) => onChange({ [t.key]: c === true ? "1" : null })} />
                {t.label}
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            {count > 0 && <Button type="button" variant="outline" className="h-11" onClick={onClear}>Effacer</Button>}
            <Button type="button" className="h-11 flex-1" onClick={() => setOpen(false)}>{result}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Phones: what is filtering the list right now, each removable in one tap. */
export function FilterChips({ filters, toggles, params, onChange }: Omit<Props, "sort">) {
  return activeFilters({ filters, toggles, params }).map((f) => (
    <button
      key={f.key}
      type="button"
      onClick={() => onChange({ [f.key]: null })}
      aria-label={`Retirer le filtre ${f.name} : ${f.label}`}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-sunken px-3.5 text-[13px] font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:hidden"
    >
      {f.label}
      <X className="size-3.5" aria-hidden />
    </button>
  ));
}
