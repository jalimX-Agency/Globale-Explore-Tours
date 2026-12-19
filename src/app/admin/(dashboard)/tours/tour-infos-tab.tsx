"use client";

import type { Control } from "react-hook-form";
import { Input } from "@/components/admin/ui/input";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";
import { FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/admin/ui/form";
import { TrilingualChipListField } from "@/components/admin/trilingual-chip-list-field";
import { BiField, TextField, TRANSLATIONS, type Translation } from "@/components/admin/editor/fields";
import { THEMES, TRAVELER_TYPES, FORMATS, type TourFormValues } from "./schema";

const CATEGORIES = [
  { value: "activity", label: "Activité" },
  { value: "tour", label: "Circuit" },
  { value: "multi-day", label: "Séjour plusieurs jours" },
  { value: "transfer", label: "Transfert" },
];

// Same 5 keys as the public "Trip Finder" (t("feelings.*") in fr/en/es.ts) — this is the
// tag it filters tours by, distinct from Theme above.
const FEELINGS = [
  { value: "revitalized", label: "Ressourcé" },
  { value: "freedom", label: "Libre" },
  { value: "distraction", label: "Émerveillé" },
  { value: "challenged", label: "Stimulé" },
  { value: "contentment", label: "Apaisé" },
];

const MONTHS = [
  { value: "january", label: "Janvier" },
  { value: "february", label: "Février" },
  { value: "march", label: "Mars" },
  { value: "april", label: "Avril" },
  { value: "may", label: "Mai" },
  { value: "june", label: "Juin" },
  { value: "july", label: "Juillet" },
  { value: "august", label: "Août" },
  { value: "september", label: "Septembre" },
  { value: "october", label: "Octobre" },
  { value: "november", label: "Novembre" },
  { value: "december", label: "Décembre" },
];

const DURATION_UNITS = [
  { value: "days", label: "Jours" },
  { value: "nights", label: "Nuits" },
  { value: "hours", label: "Heures" },
];

const CURRENCIES = [
  { value: "EUR", label: "EUR — Euro" },
  { value: "USD", label: "USD — Dollar" },
  { value: "GBP", label: "GBP — Livre sterling" },
  { value: "MAD", label: "MAD — Dirham" },
];

type FormControlType = Control<TourFormValues>;

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 border-b border-line pb-7 last:border-b-0">
      <h2 className="font-heading text-base font-medium uppercase">{title}</h2>
      {children}
    </section>
  );
}

function SelectField({
  control,
  name,
  label,
  options,
}: {
  control: FormControlType;
  name: "format" | "category" | "theme" | "feeling" | "currency" | "durationUnit";
  label: string;
  options: { value: string; label: string }[];
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="content-start">
          <FormLabel>{label}</FormLabel>
          <Select
            value={field.value}
            onValueChange={(v) => field.onChange(v ?? "")}
            items={Object.fromEntries(options.map((o) => [o.value, o.label]))}
          >
            <FormControl>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choisir..." />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              {options.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function NumberField({
  control,
  name,
  label,
  min,
}: {
  control: FormControlType;
  name: "price" | "originalPrice" | "durationValue" | "maxGuests" | "order";
  label: string;
  min?: number;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="content-start">
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input
              type="number"
              min={min}
              {...field}
              onChange={(e) => field.onChange(Math.max(min ?? 0, e.target.valueAsNumber || 0))}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

// A set of checkboxes stored as one comma-separated string.
function CheckList({
  control,
  name,
  legend,
  options,
}: {
  control: FormControlType;
  name: "travelerTypes" | "bestMonths";
  legend: string;
  options: { value: string; label: string }[];
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => {
        const selected = field.value.split(",").map((s) => s.trim()).filter(Boolean);
        return (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">{legend}</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {options.map((o) => (
                <label key={o.value} className="flex min-h-6 items-center gap-2 text-sm">
                  <Checkbox
                    checked={selected.includes(o.value)}
                    onCheckedChange={(checked) =>
                      field.onChange(
                        (checked ? [...selected, o.value] : selected.filter((v) => v !== o.value)).join(",")
                      )
                    }
                  />
                  {o.label}
                </label>
              ))}
            </div>
          </fieldset>
        );
      }}
    />
  );
}

function Flag({ control, name, label }: { control: FormControlType; name: "featured" | "hidden"; label: string }) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="flex flex-row items-center gap-2 space-y-0 self-end pb-2">
          <FormControl>
            <Checkbox checked={field.value} onCheckedChange={field.onChange} />
          </FormControl>
          <FormLabel className="font-normal">{label}</FormLabel>
        </FormItem>
      )}
    />
  );
}

export function TourInfosTab({ control, lang }: { control: FormControlType; lang: Translation }) {
  return (
    <div className="max-w-4xl space-y-7">
      <Block title="Identité">
        <BiField control={control} name="name" label="Nom" lang={lang} required />
        <BiField control={control} name="tagline" label="Accroche" lang={lang} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField control={control} name="slug" label="Lien (slug)" placeholder="marrakech-city-tour" required />
          <SelectField control={control} name="format" label="Format" options={FORMATS} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField control={control} name="category" label="Catégorie" options={CATEGORIES} />
          <SelectField control={control} name="theme" label="Thème" options={THEMES} />
          <SelectField control={control} name="feeling" label="Ressenti (Trip Finder)" options={FEELINGS} />
        </div>
      </Block>

      <Block title="Tarif et logistique">
        <div className="grid gap-4 sm:grid-cols-3">
          <NumberField control={control} name="price" label="Prix" />
          <NumberField control={control} name="originalPrice" label="Prix barré (optionnel)" />
          <SelectField control={control} name="currency" label="Devise" options={CURRENCIES} />
          <NumberField control={control} name="durationValue" label="Durée" min={1} />
          <SelectField control={control} name="durationUnit" label="Unité" options={DURATION_UNITS} />
          <NumberField control={control} name="maxGuests" label="Participants max." />
        </div>
        <TextField control={control} name="departureFrom" label="Départ depuis" />
        <CheckList control={control} name="travelerTypes" legend="Types de voyageurs" options={TRAVELER_TYPES} />
        <CheckList control={control} name="bestMonths" legend="Meilleure période (Trip Finder)" options={MONTHS} />
        <p className="text-xs text-muted-foreground">
          Aucun mois coché : le voyage apparaît quel que soit le mois choisi sur le Trip Finder.
        </p>
      </Block>

      <Block title="Description">
        <BiField control={control} name="description" label="Description courte" lang={lang} multiline />
        <BiField control={control} name="longDescription" label="Description détaillée" lang={lang} multiline />
        <div className="grid gap-4 md:grid-cols-2">
          <TrilingualChipListField control={control} baseName="includes" label="Inclus (français)" lang="fr" />
          <TrilingualChipListField
            key={lang}
            control={control}
            baseName="includes"
            label={`Inclus (${TRANSLATIONS[lang].name})`}
            lang={lang}
          />
        </div>
      </Block>

      <Block title="Visibilité">
        <div className="flex flex-wrap items-end gap-6">
          <div className="w-40">
            <NumberField control={control} name="order" label="Ordre d'affichage" />
          </div>
          <Flag control={control} name="featured" label="Mise en avant" />
          <Flag control={control} name="hidden" label="Masqué (hors du site public)" />
        </div>
      </Block>
    </div>
  );
}
