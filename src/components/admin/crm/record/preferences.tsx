"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { SEASONS, TRIP_TYPES, type Preferences } from "@/lib/crm-types";
import { savePreferences } from "@/app/admin/(crm)/crm/work-actions";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { Label } from "../inline-editor";
import { useRecord } from "./context";
import { Choices, FormDialog, type DialogProps } from "./form-dialog";

export const perPerson = (p: Preferences) => (p.budget_cents ? `${Math.round(p.budget_cents / 100).toLocaleString("fr-FR")} € par personne` : null);

/** What the person likes, to offer the right trip. */
export function PreferencesSection({ headingClass }: { headingClass: string }) {
  const { c, ask } = useRecord();
  const p = c.preferences;
  const rows = p && ([
    ["Aime", p.types?.join(", ")], ["Envies", p.destinations], ["Quand", p.seasons?.join(", ")],
    ["Budget", perPerson(p)], ["Voyageurs", p.travelers_count], ["Besoins", p.needs],
  ] as const).filter(([, v]) => v);

  return (
    <section aria-labelledby="titre-preferences">
      <div className="mb-1 flex min-h-9 items-center justify-between gap-3">
        <h2 id="titre-preferences" className={headingClass}>Préférences</h2>
        {rows && !c.archived && <Button variant="ghost" className="max-lg:h-11" aria-label="Modifier les préférences" onClick={() => ask({ kind: "preferences" })}><Pencil aria-hidden />Modifier</Button>}
      </div>
      {rows ? (
        <dl className="divide-y divide-line text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex min-h-10 items-center justify-between gap-4 py-1 max-lg:min-h-11">
              <dt className="shrink-0 text-muted-foreground">{label}</dt>
              <dd className="min-w-0 text-right font-medium break-words whitespace-pre-line">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="text-sm text-muted-foreground">
          <p>{c.archived ? "Aucune préférence notée." : "Ses envies, sa saison, son budget : pour lui proposer le bon voyage."}</p>
          {!c.archived && <Button variant="outline" className="mt-2.5 max-lg:h-11" aria-label="Ajouter des préférences" onClick={() => ask({ kind: "preferences" })}>Ajouter</Button>}
        </div>
      )}
    </section>
  );
}

const digits = (s: string) => s.replace(/\D/g, "");

export function PreferencesDialog({ contactId, name, preferences: p, ...props }: DialogProps & { contactId: number; name: string; preferences: Preferences | null }) {
  const id = useId();
  const [first] = useState(() => ({
    types: p?.types ?? [], destinations: p?.destinations ?? "", seasons: p?.seasons ?? [],
    budget: p?.budget_cents ? Math.round(p.budget_cents / 100).toLocaleString("fr-FR").replace(/\s/g, " ") : "", travelers: p?.travelers_count ? String(p.travelers_count) : "", needs: p?.needs ?? "",
  }));
  const [v, setV] = useState(first);
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => setV((x) => ({ ...x, [k]: value }));
  const budget = Number(digits(v.budget));
  const values: Preferences = {
    types: v.types, destinations: v.destinations.trim() || null, seasons: v.seasons,
    budget_cents: budget ? budget * 100 : null, travelers_count: Number(v.travelers) || null, needs: v.needs.trim() || null,
  };
  const some = Object.values(values).some((x) => (Array.isArray(x) ? x.length : x));

  return (
    <FormDialog
      {...props}
      title={`Préférences de ${name}`}
      submit="Enregistrer"
      dirty={JSON.stringify(v) !== JSON.stringify(first)}
      save={() => savePreferences(contactId, values)}
      onSaved={() => { toast.success(some ? "Préférences enregistrées." : "Aucune préférence notée."); props.onClose(); }}
    >
      <Choices legend="Type de voyage" options={TRIP_TYPES} value={v.types} onChange={(x) => set("types", x)} />
      <Label text="Destinations souhaitées">
        <Input value={v.destinations} maxLength={255} placeholder="Ex. Japon, Islande" onChange={(e) => set("destinations", e.target.value)} />
      </Label>
      <Choices legend="Quand" options={SEASONS} value={v.seasons} onChange={(x) => set("seasons", x)} />
      <div className="grid grid-cols-2 items-end gap-3">
        <Label text="Budget par personne (€)">
          <Input inputMode="numeric" value={v.budget} maxLength={12} className="tabular-nums" onChange={(e) => set("budget", e.target.value.replace(/[^\d\s]/g, ""))} onBlur={() => set("budget", budget ? budget.toLocaleString("fr-FR").replace(/\s/g, " ") : "")} />
        </Label>
        <Label text="Nombre de voyageurs">
          <Input inputMode="numeric" value={v.travelers} className="tabular-nums" onChange={(e) => { const n = digits(e.target.value).slice(0, 3); set("travelers", Number(n) > 200 ? "200" : n); }} />
        </Label>
      </div>
      <Label text="Besoins spécifiques">
        <Textarea rows={2} maxLength={1000} value={v.needs} placeholder="Ex. sans noix, chambre au rez-de-chaussée" aria-describedby={`${id}-needs`} onChange={(e) => set("needs", e.target.value)} />
        <span id={`${id}-needs`} className="text-[13px] text-muted-foreground">Seulement ce qui sert au voyage, avec l&apos;accord de la personne. Repris dans ses dossiers.</span>
      </Label>
    </FormDialog>
  );
}
