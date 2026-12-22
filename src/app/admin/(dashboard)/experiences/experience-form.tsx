"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ChevronRight, Plus } from "lucide-react";

import { listHref } from "@/components/admin/list-params";
import { Button } from "@/components/admin/ui/button";
import { Badge } from "@/components/admin/ui/badge";
import { TabsContent } from "@/components/admin/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";

import { EditorFrame } from "@/components/admin/editor/editor-frame";
import { withoutEmpty } from "@/components/admin/editor/without-empty";
import { RowThumbnail } from "@/components/admin/row-thumbnail";
import { type Translation } from "@/components/admin/editor/fields";
import { Empty } from "@/components/admin/editor/list";

import {
  experienceTypeFormSchema,
  TRAVELER_TYPE_KEYS,
  THEME_FILTER_KEYS,
  type ExperienceTypeFormValues,
} from "./schema";
import { createExperienceType, updateExperienceType, deleteExperienceType } from "./actions";
import { ExperienceTripsPanel, type TripOption } from "./experience-trips-panel";
import { ExperienceInfosTab, type DestinationOption, type ParentOption } from "./experience-infos-tab";
import { BestDestinationsEditor, ReassuranceEditor, ExperienceFaqEditor } from "./experience-lists";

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

const KIND_LABELS = { who: "Qui voyage (Who)", what: "Que faire (What)", private: "Voyage privé (Private Travel)" };

function typeBadgeLabel(values: ExperienceTypeFormValues): string {
  if (values.kind === "who" && values.travelerTypeKey) {
    return TRAVELER_TYPE_LABELS[values.travelerTypeKey as keyof typeof TRAVELER_TYPE_LABELS] ?? values.travelerTypeKey;
  }
  if (values.filterTheme) {
    return THEME_FILTER_LABELS[values.filterTheme as keyof typeof THEME_FILTER_LABELS] ?? values.filterTheme;
  }
  return KIND_LABELS[values.kind];
}

type ChildOption = {
  id: string;
  slug: string;
  heroTitle: string;
  cardImage: string;
  filterTheme: string;
  filterMonths: string;
  order: number;
};

// Same "when / type / persona" bucketing already used to group sub-pages on the public page
// (see buildSubPageGroups in src/app/[locale]/experience-types/[...slug]/page.tsx) — filtering
// by the identical groups the admin already sees live keeps this one mental model, not a new
// ad-hoc taxonomy just for this dropdown.
type SubPageGroup = "when" | "type" | "persona";
const SUB_PAGE_GROUP_LABELS: Record<SubPageGroup, string> = {
  when: "Quand partir ?",
  type: "Quel type de séjour ?",
  persona: "Qui voyage ?",
};
function subPageGroup(child: ChildOption): SubPageGroup {
  if (child.filterMonths) return "when";
  if (child.filterTheme) return "type";
  return "persona";
}

export function ExperienceTypeForm({
  experienceTypeId,
  defaultValues,
  trips,
  destinations,
  parentOptions = [],
  childPages = [],
}: {
  experienceTypeId?: string;
  defaultValues: ExperienceTypeFormValues;
  trips?: TripOption[];
  destinations: DestinationOption[];
  parentOptions?: ParentOption[];
  childPages?: ChildOption[];
}) {
  const [tab, setTab] = useState("infos");
  const [lang, setLang] = useState<Translation>("en");
  const [subPageGroupFilter, setSubPageGroupFilter] = useState<"all" | SubPageGroup>("all");
  const [subPageSort, setSubPageSort] = useState<"name" | "order">("order");

  const form = useForm<ExperienceTypeFormValues>({
    resolver: zodResolver(experienceTypeFormSchema),
    defaultValues,
  });
  const values = useWatch({ control: form.control }) as ExperienceTypeFormValues;

  function prepare(raw: ExperienceTypeFormValues) {
    const next: ExperienceTypeFormValues = {
      ...raw,
      bestDestinations: withoutEmpty(raw.bestDestinations),
      reassurance: withoutEmpty(raw.reassurance),
      faqs: withoutEmpty(raw.faqs),
    };
    const dropped = (["bestDestinations", "reassurance", "faqs"] as const).some((k) => next[k].length < raw[k].length);
    if (dropped) toast.info("Les éléments vides n'ont pas été enregistrés.");
    return next;
  }

  // Every validated field is on the first tab: open it and say what is wrong.
  function onInvalid(errors: object) {
    setTab("infos");
    return Object.values(errors)[0]?.message ?? "Vérifiez les champs de l'onglet Informations.";
  }

  const currentParent = parentOptions.find((p) => p.id === values.parentId);
  const filteredSubPages = childPages
    .filter((c) => subPageGroupFilter === "all" || subPageGroup(c) === subPageGroupFilter)
    .sort((a, b) => (subPageSort === "name" ? (a.heroTitle || "").localeCompare(b.heroTitle || "", "fr") : a.order - b.order));
  const hrefOptions = destinations.map((d) => ({ value: `/destinations/${d.regionSlug}/${d.slug}`, label: d.name }));
  const count = (n: number) => (n > 0 ? ` · ${n}` : "");
  const showTrips = !!trips && values.kind === "who";
  const translatable = tab !== "trips" && tab !== "subpages";

  return (
    <EditorFrame
      form={form}
      title={experienceTypeId ? values.heroTitle || "Modifier la page" : "Nouvelle page"}
      badge={experienceTypeId && <Badge variant="outline">{typeBadgeLabel(values)}</Badge>}
      crumbs={[
        { label: "Site web public", href: "/admin/site" },
        { label: "Expériences", href: "/admin/experiences" },
        ...(currentParent
          ? [{ label: currentParent.heroTitle || currentParent.slug, href: `/admin/experiences/${currentParent.id}` }]
          : []),
        { label: experienceTypeId ? values.heroTitle || "Modifier" : "Nouvelle page" },
      ]}
      publicHref={experienceTypeId ? `/fr/experience-types/${defaultValues.slug}` : null}
      tab={tab}
      onTab={setTab}
      tabs={[
        { value: "infos", label: "Informations" },
        { value: "destinations", label: `Meilleures destinations${count(values.bestDestinations.length)}` },
        { value: "reassurance", label: `Réassurance${count(values.reassurance.length)}` },
        { value: "faqs", label: `FAQ${count(values.faqs.length)}` },
        ...(showTrips ? [{ value: "trips", label: "Voyages" }] : []),
        ...(experienceTypeId ? [{ value: "subpages", label: `Sous-pages${count(childPages.length)}` }] : []),
      ]}
      lang={translatable ? lang : undefined}
      onLang={setLang}
      prepare={prepare}
      save={(next) => (experienceTypeId ? updateExperienceType(experienceTypeId, next) : createExperienceType(next))}
      onInvalid={onInvalid}
      remove={
        experienceTypeId
          ? {
              label: "Supprimer la page",
              title: "Supprimer définitivement cette page ?",
              description: (
                <>
                  La page et tout son contenu associé (destinations mises en avant, réassurance, questions fréquentes)
                  seront supprimés. La page publique correspondante cessera de fonctionner.
                  {childPages.length > 0 && (
                    <strong className="text-destructive">
                      {" "}
                      Ses {childPages.length} sous-page{childPages.length > 1 ? "s" : ""} seront également supprimée
                      {childPages.length > 1 ? "s" : ""}.
                    </strong>
                  )}{" "}
                  Cette action est irréversible.
                </>
              ),
              run: () => deleteExperienceType(experienceTypeId),
              done: "Page supprimée",
              href: () => listHref("/admin/experiences"),
            }
          : undefined
      }
    >
      <TabsContent value="infos" className="max-w-4xl pt-6">
        <ExperienceInfosTab lang={lang} destinations={destinations} parentOptions={parentOptions} />
      </TabsContent>
      <TabsContent value="destinations" className="pt-6">
        <BestDestinationsEditor lang={lang} hrefOptions={hrefOptions} />
      </TabsContent>
      <TabsContent value="reassurance" className="pt-6">
        <ReassuranceEditor lang={lang} />
      </TabsContent>
      <TabsContent value="faqs" className="pt-6">
        <ExperienceFaqEditor lang={lang} />
      </TabsContent>
      {showTrips && (
        <TabsContent value="trips" className="pt-6">
          <ExperienceTripsPanel travelerTypeKey={values.travelerTypeKey} trips={trips} />
        </TabsContent>
      )}
      {experienceTypeId && (
        <TabsContent value="subpages" className="max-w-4xl space-y-4 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-foreground">
                Sous-pages — {childPages.length} page{childPages.length > 1 ? "s" : ""}
              </h2>
              <Button render={<Link href={`/admin/experiences/new?parent=${experienceTypeId}`} />} nativeButton={false} variant="outline" size="sm">
                <Plus />
                Ajouter une sous-page
              </Button>
            </div>

            {childPages.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={subPageGroupFilter}
                  onValueChange={(v) => v && setSubPageGroupFilter(v as "all" | SubPageGroup)}
                  items={{ all: "Tous les groupes", ...SUB_PAGE_GROUP_LABELS }}
                >
                  <SelectTrigger size="sm" className="w-52">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tous les groupes</SelectItem>
                    {(Object.keys(SUB_PAGE_GROUP_LABELS) as SubPageGroup[]).map((key) => (
                      <SelectItem key={key} value={key}>
                        {SUB_PAGE_GROUP_LABELS[key]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={subPageSort} onValueChange={(v) => v && setSubPageSort(v as "name" | "order")} items={{ order: "Trier par : Ordre", name: "Trier par : Nom" }}>
                  <SelectTrigger size="sm" className="w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="order">Trier par : Ordre</SelectItem>
                    <SelectItem value="name">Trier par : Nom</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {childPages.length === 0 ? (
              <Empty>Aucune sous-page pour l&apos;instant.</Empty>
            ) : filteredSubPages.length === 0 ? (
              <Empty>Aucune sous-page dans ce groupe.</Empty>
            ) : (
              <div className="divide-y divide-line overflow-hidden rounded-lg border border-line">
                {filteredSubPages.map((child) => (
                  <Link
                    key={child.id}
                    href={`/admin/experiences/${child.id}`}
                    className="group flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-sunken"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <RowThumbnail src={child.cardImage} alt={child.heroTitle} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{child.heroTitle || "(sans titre)"}</p>
                        <p className="truncate text-xs text-muted-foreground">/{child.slug}</p>
                      </div>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground" />
                  </Link>
                ))}
              </div>
            )}
        </TabsContent>
      )}
    </EditorFrame>
  );
}
