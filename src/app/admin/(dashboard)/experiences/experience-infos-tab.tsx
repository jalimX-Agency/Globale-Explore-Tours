"use client";

// The "Informations" tab of an experience page: identity and tour filter, menu card, hero, overview.
import { useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";

import { BiField, type Translation } from "@/components/admin/editor/fields";
import { MediaUploadField } from "@/components/admin/media-upload-field";
import { Button } from "@/components/admin/ui/button";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { Input } from "@/components/admin/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";
import { FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/admin/ui/form";

import {
  TRAVELER_TYPE_KEYS,
  THEME_FILTER_KEYS,
  MONTH_FILTER_KEYS,
  type ExperienceTypeFormValues,
} from "./schema";

const TRAVELER_TYPE_LABELS: Record<(typeof TRAVELER_TYPE_KEYS)[number], string> = {
  family: "Famille",
  couples: "Couples",
  groups: "Groupes",
  honeymoon: "Lune de miel",
  solo: "Solo",
};

const THEME_FILTER_LABELS: Record<(typeof THEME_FILTER_KEYS)[number], string> = {
  adventure: "Aventure",
  culture: "Culture",
  relax: "Détente",
  family: "Famille",
};

const MONTH_FILTER_LABELS: Record<(typeof MONTH_FILTER_KEYS)[number], string> = {
  january: "Janvier",
  february: "Février",
  march: "Mars",
  april: "Avril",
  may: "Mai",
  june: "Juin",
  july: "Juillet",
  august: "Août",
  september: "Septembre",
  october: "Octobre",
  november: "Novembre",
  december: "Décembre",
};

const KIND_LABELS = { who: "Qui voyage (Who)", what: "Que faire (What)", private: "Voyage privé (Private Travel)" };

export type ParentOption = { id: string; slug: string; heroTitle: string; kind: string };
export type DestinationOption = { id: string; slug: string; name: string; regionSlug: string };

function Block({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <div>
        <h2 className="font-heading text-lg font-medium uppercase">{title}</h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export function ExperienceInfosTab({
  lang,
  destinations,
  parentOptions,
}: {
  lang: Translation;
  destinations: DestinationOption[];
  parentOptions: ParentOption[];
}) {
  const form = useFormContext<ExperienceTypeFormValues>();
  const values = useWatch({ control: form.control }) as ExperienceTypeFormValues;
  type FilterMode = "none" | "theme" | "months" | "destination";
  const [filterMode, setFilterMode] = useState<FilterMode>(() => {
    const v = form.getValues();
    return v.filterDestinationId ? "destination" : v.filterMonths ? "months" : v.filterTheme ? "theme" : "none";
  });
  // The last part of the link; a sub-page is prefixed with its parent's.
  const [leafSlug, setLeafSlug] = useState(() => {
    const v = form.getValues();
    const parent = parentOptions.find((p) => p.id === v.parentId)?.slug ?? "";
    return parent && v.slug.startsWith(`${parent}/`) ? v.slug.slice(parent.length + 1) : v.slug;
  });

  return (
    <div className="space-y-6">
      <Block title="Identité">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="parentId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Page parente</FormLabel>
                <Select
                  value={field.value || "none"}
                  onValueChange={(v) => {
                    const nextParentId = v === "none" ? "" : (v ?? "");
                    field.onChange(nextParentId);
                    const nextParent = parentOptions.find((p) => p.id === nextParentId);
                    form.setValue("slug", nextParent ? `${nextParent.slug}/${leafSlug}` : leafSlug, { shouldDirty: true });
                    if (nextParent) form.setValue("kind", nextParent.kind === "what" || nextParent.kind === "private" ? nextParent.kind : "who", { shouldDirty: true });
                  }}
                  items={{
                    none: "Aucune (page principale)",
                    ...Object.fromEntries(parentOptions.map((p) => [p.id, p.heroTitle || p.slug])),
                  }}
                >
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="none">Aucune (page principale)</SelectItem>
                    {parentOptions.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.heroTitle || p.slug}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="kind"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Type de page</FormLabel>
                <Select value={field.value} onValueChange={(v) => v && field.onChange(v)} items={KIND_LABELS}>
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="who">{KIND_LABELS.who}</SelectItem>
                    <SelectItem value="what">{KIND_LABELS.what}</SelectItem>
                    <SelectItem value="private">{KIND_LABELS.private}</SelectItem>
                  </SelectContent>
                </Select>
              </FormItem>
            )}
          />
        </div>

        {values.parentId ? (
          <FormItem>
            <FormLabel>
              Lien (dans /{parentOptions.find((p) => p.id === values.parentId)?.slug}/...)
            </FormLabel>
            <FormControl>
              <Input
                value={leafSlug}
                dir="ltr"
                placeholder="travel-pre-school-children"
                onChange={(e) => {
                  setLeafSlug(e.target.value);
                  const parent = parentOptions.find((p) => p.id === values.parentId);
                  form.setValue("slug", parent ? `${parent.slug}/${e.target.value}` : e.target.value, { shouldDirty: true });
                }}
              />
            </FormControl>
            <FormMessage>{form.formState.errors.slug?.message}</FormMessage>
          </FormItem>
        ) : (
          <FormField
            control={form.control}
            name="slug"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  Lien (slug) <span className="text-brand-accent">*</span>
                </FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    dir="ltr"
                    placeholder="family-holidays"
                    onChange={(e) => {
                      field.onChange(e);
                      setLeafSlug(e.target.value);
                    }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        {values.kind === "who" && (
          <>
            <FormField
              control={form.control}
              name="travelerTypeKey"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Type de voyageur (clé) {!values.parentId && <span className="text-brand-accent">*</span>}
                  </FormLabel>
                  <FormControl>
                    <Input {...field} dir="ltr" list="traveler-type-key-options" placeholder="family" />
                  </FormControl>
                  <datalist id="traveler-type-key-options">
                    {TRAVELER_TYPE_KEYS.map((key) => (
                      <option key={key} value={key}>
                        {TRAVELER_TYPE_LABELS[key]}
                      </option>
                    ))}
                  </datalist>
                  <FormMessage />
                </FormItem>
              )}
            />
            <p className="text-xs text-muted-foreground">
              Cette clé détermine quels voyages du catalogue s&apos;affichent sur cette page
              (ceux dont le champ « Types de voyageurs » dans la fiche Voyage la contient) —
              utilisez une des valeurs suggérées, ou tapez-en une nouvelle pour créer un type
              entièrement inédit. Vous pourrez ensuite choisir précisément quels voyages y
              correspondent depuis l&apos;onglet « Voyages ».
              {values.parentId && " Laissez vide pour hériter des voyages de la page parente."}
            </p>
          </>
        )}

        {values.kind !== "private" && (
          <div className="space-y-3 rounded-lg border border-border p-3">
            <p className="text-xs text-muted-foreground">
              {values.parentId
                ? "Optionnel — affinez les voyages affichés sur cette sous-page par thème, période ou destination. Laissez sur « Aucun » pour hériter de la page parente."
                : "Les voyages affichés sur cette page sont ceux qui correspondent à un thème, une période, ou une destination précise."}
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["none", "Aucun"],
                  ["theme", "Par thème"],
                  ["months", "Par période"],
                  ["destination", "Par destination"],
                ] as const
              ).map(([mode, label]) => (
                <Button
                  key={mode}
                  type="button"
                  variant={filterMode === mode ? "default" : "outline"}
                  aria-pressed={filterMode === mode}
                  size="sm"
                  onClick={() => {
                    setFilterMode(mode);
                    if (mode !== "theme") form.setValue("filterTheme", "", { shouldDirty: true });
                    if (mode !== "months") form.setValue("filterMonths", "", { shouldDirty: true });
                    if (mode !== "destination") form.setValue("filterDestinationId", "", { shouldDirty: true });
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>

            {filterMode === "theme" && (
              <FormField
                control={form.control}
                name="filterTheme"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Thème</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={(v) => field.onChange(v ?? "")}
                      items={THEME_FILTER_LABELS}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Choisir un thème..." />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {THEME_FILTER_KEYS.map((key) => (
                          <SelectItem key={key} value={key}>
                            {THEME_FILTER_LABELS[key]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            {filterMode === "months" && (
              <FormField
                control={form.control}
                name="filterMonths"
                render={({ field }) => {
                  const selected = field.value ? field.value.split(",").map((s) => s.trim()).filter(Boolean) : [];
                  return (
                    <FormItem>
                      <FormLabel>Mois</FormLabel>
                      <div className="flex flex-wrap gap-x-4 gap-y-2">
                        {MONTH_FILTER_KEYS.map((key) => (
                          <label key={key} className="flex items-center gap-2 text-sm font-normal">
                            <Checkbox
                              checked={selected.includes(key)}
                              onCheckedChange={(checked) => {
                                const next = checked ? [...selected, key] : selected.filter((v) => v !== key);
                                field.onChange(next.join(","));
                              }}
                            />
                            {MONTH_FILTER_LABELS[key]}
                          </label>
                        ))}
                      </div>
                    </FormItem>
                  );
                }}
              />
            )}

            {filterMode === "destination" && (
              <FormField
                control={form.control}
                name="filterDestinationId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Destination</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={(v) => field.onChange(v ?? "")}
                      items={Object.fromEntries(destinations.map((d) => [d.id, d.name]))}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Choisir une destination..." />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {destinations.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
            )}
          </div>
        )}
      </Block>

      <Block title="Carte" hint="La petite carte du menu « Expériences », de la page d'accueil et de la page Expériences.">
        <BiField control={form.control} name="cardTitle" label="Titre court" lang={lang} required />
        <BiField control={form.control} name="cardDescription" label="Description courte" lang={lang} multiline />
        <MediaUploadField control={form.control} name="cardImage" label="Image de la carte" folder="experience-types" />
      </Block>

      <Block title="Haut de page">
        <BiField control={form.control} name="heroTitle" label="Titre" lang={lang} required />
        <BiField control={form.control} name="heroSubtitle" label="Sous-titre" lang={lang} multiline />
        <MediaUploadField
          control={form.control}
          name="heroImage"
          label="Image affichée en haut de la page"
          folder="experience-types"
          size="lg"
        />
      </Block>

      <Block title="Présentation">
        <BiField control={form.control} name="overviewTitle" label="Titre de la présentation" lang={lang} />
        <BiField control={form.control} name="overviewBody" label="Texte de présentation" lang={lang} multiline />
      </Block>

      <FormField
        control={form.control}
        name="order"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Ordre d&apos;affichage</FormLabel>
            <FormControl>
              <Input type="number" {...field} onChange={(e) => field.onChange(e.target.valueAsNumber || 0)} className="w-28" />
            </FormControl>
          </FormItem>
        )}
      />
    </div>
  );
}
