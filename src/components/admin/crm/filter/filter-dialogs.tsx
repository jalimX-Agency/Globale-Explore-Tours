"use client";

import { useEffect, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import type { FilterOptions, FilterQuery, SavedFilter } from "@/lib/crm-types";
import { deleteFilter, filterOptions, saveFilter } from "@/app/admin/(crm)/crm/work-actions";
import { Button } from "@/components/admin/ui/button";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { fieldBase } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";
import { Label } from "../inline-editor";
import { FormDialog, type DialogProps } from "../record/form-dialog";
import { FILTERS, pick, type Filters } from "./filters";

const ALL = { destination: "Toutes", tag: "Toutes", country: "Tous", source: "Tous" };

export function FilterDialog({ filters, onApply, ...props }: DialogProps & { filters: Filters; onApply: (f: Filters) => void }) {
  const [v, setV] = useState(filters);
  const [options, setOptions] = useState<FilterOptions | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stale = false;
    filterOptions().then((o) => { if (!stale) setOptions(o); }, () => { if (!stale) setOptions("failed"); });
    return () => { stale = true; };
  }, [attempt]);

  const known = options && options !== "failed" ? options : null;
  const lists = {
    destination: known?.destinations.map((d) => ({ value: d, label: d })),
    tag: known?.tags.map((d) => ({ value: d, label: d })),
    country: known?.countries.map((d) => ({ value: d, label: d })),
    source: known?.sources,
  };

  return (
    <FormDialog {...props} title="Filtrer les fiches" submit="Voir les fiches" dirty={false} save={async () => ({ ok: true })} onSaved={() => onApply(pick(v))}>
      {options === "failed" && <p role="alert">Les choix n&apos;ont pas répondu. <Button type="button" variant="link" className="max-lg:h-11" onClick={() => { setOptions(null); setAttempt((n) => n + 1); }}>Réessayer</Button></p>}
      <div className="grid gap-4 sm:grid-cols-2" aria-busy={options === null}>
        {FILTERS.map(({ key, label }) => {
          const list = lists[key];
          const value = v[key] ?? "";
          return (
            <Label key={key} text={label}>
              <select value={value} disabled={!list} onChange={(e) => setV({ ...v, [key]: e.target.value })} className={cn(fieldBase, "h-9 max-lg:h-11 max-lg:text-base")}>
                <option value="">{options === null ? "Chargement…" : ALL[key]}</option>
                {/* A tag taken off every record, or a country nobody has any more, still shows what the list is filtered by. */}
                {value && !list?.some((o) => o.value === value) && <option value={value}>{value}</option>}
                {list?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Label>
          );
        })}
      </div>
      <p className="text-[13px] text-muted-foreground">Une destination compte si la personne l&apos;a demandée, y est partie ou en a envie.</p>
    </FormDialog>
  );
}

function NameField({ value, error, onChange }: { value: string; error?: string; onChange: (v: string) => void }) {
  return (
    <Label text="Nom">
      <Input autoFocus value={value} maxLength={40} autoComplete="off" aria-invalid={!!error} aria-describedby={error ? "filter-name" : undefined} onFocus={(e) => e.target.select()} onChange={(e) => onChange(e.target.value)} />
      {error && <span id="filter-name" role="alert" className="text-[13px] text-destructive">{error}</span>}
    </Label>
  );
}

/** `opened`: the saved filter the list was opened with, then changed. */
export function SaveFilterDialog({ query, summary, opened, onSaved, ...props }: DialogProps & { query: FilterQuery; summary: string[]; opened?: SavedFilter; onSaved: (id: number) => void }) {
  const fresh = summary.join(" ").slice(0, 40);
  const [replace, setReplace] = useState(!!opened);
  const [name, setName] = useState(opened?.name ?? fresh);
  const [error, setError] = useState<string>();

  return (
    <FormDialog
      {...props}
      title="Enregistrer ce filtre"
      submit="Enregistrer"
      dirty={false}
      check={() => { const e = name.trim() ? undefined : "Donnez un nom à ce filtre."; setError(e); return !e; }}
      save={async () => {
        const res = await saveFilter(opened && replace ? opened.id : null, name.trim(), query);
        if (res.field !== "name") return res;
        setError(res.error);
        return { error: "", id: undefined };
      }}
      onSaved={(res) => { toast.success("Filtre enregistré."); onSaved(res.id!); }}
    >
      <p>{summary.join(", ")}</p>
      {opened && (
        <label className="flex items-center gap-2.5 max-lg:min-h-11">
          <Checkbox checked={replace} onCheckedChange={(x) => { setReplace(x === true); setName(x === true ? opened.name : fresh === opened.name ? "" : fresh); setError(undefined); }} />
          Remplacer « {opened.name} »
        </label>
      )}
      <NameField value={name} error={error} onChange={(x) => { setName(x); setError(undefined); }} />
      <p className="text-[13px] text-muted-foreground">Les autres ne le voient pas. Vous le retrouvez sur tous vos appareils.</p>
    </FormDialog>
  );
}

export function EditFilterDialog({ filter, onSaved, onDeleted, ...props }: DialogProps & { filter: SavedFilter; onSaved: () => void; onDeleted: () => void }) {
  const [name, setName] = useState(filter.name);
  const [error, setError] = useState<string>();
  const [removing, setRemoving] = useState(false);

  async function remove() {
    if (removing) return;
    setRemoving(true);
    try {
      const res = await deleteFilter(filter.id);
      if (!res.ok) return void toast.error(res.error ?? "Le filtre n'a pas été supprimé.");
      onDeleted();
      toast.success("Filtre supprimé. Les fiches n'ont pas bougé.", {
        action: { label: "Annuler", onClick: () => void saveFilter(null, filter.name, filter.query).then((r) => { if (!r.ok) toast.error(r.error ?? "Le filtre n'est pas revenu."); }, () => toast.error("Le CRM n'a pas répondu. Réessayez.")) },
      });
    } catch (e) {
      unstable_rethrow(e);
      toast.error("Le CRM n'a pas répondu. Réessayez.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <FormDialog
      {...props}
      title="Modifier le filtre"
      submit="Enregistrer"
      dirty={name.trim() !== filter.name}
      check={() => { const e = name.trim() ? undefined : "Donnez un nom à ce filtre."; setError(e); return !e; }}
      save={async () => {
        const res = await saveFilter(filter.id, name.trim());
        if (res.field !== "name") return res;
        setError(res.error);
        return { error: "", id: undefined };
      }}
      onSaved={() => { toast.success("Filtre renommé."); onSaved(); }}
      aside={<Button type="button" variant="outline" className="text-destructive sm:mr-auto" disabled={removing} onClick={remove}>{removing ? "Suppression…" : "Supprimer"}</Button>}
    >
      <NameField value={name} error={error} onChange={(x) => { setName(x); setError(undefined); }} />
    </FormDialog>
  );
}
