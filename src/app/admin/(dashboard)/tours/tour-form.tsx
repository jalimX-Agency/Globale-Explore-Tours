"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { listHref } from "@/components/admin/list-params";
import { TabsContent } from "@/components/admin/ui/tabs";

import { MediaUploadField } from "@/components/admin/media-upload-field";
import { MediaUploadListField } from "@/components/admin/media-upload-list-field";
import { LangProvider } from "@/components/admin/lang-context";
import { EditorFrame } from "@/components/admin/editor/editor-frame";
import { withoutEmpty } from "@/components/admin/editor/without-empty";

import { tourFormSchema, type TourFormValues } from "./schema";
import { createTour, updateTour, deleteTour } from "./actions";
import { RouteMapEditor } from "./route-map-editor";
import { TourInfosTab } from "./tour-infos-tab";
import { ChaptersEditor, SectionsEditor, HotelsEditor } from "./tour-lists";
import { type Translation } from "@/components/admin/editor/fields";
import { Segmented } from "@/components/admin/editor/list";

type Destination = { id: string; name: string; slug?: string; regionSlug?: string };

export function TourForm({
  tourId,
  destination,
  defaultValues,
}: {
  tourId?: string;
  destination: Destination;
  defaultValues: TourFormValues;
}) {
  const [tab, setTab] = useState("infos");
  const [lang, setLang] = useState<Translation>("en");
  const [programme, setProgramme] = useState<"chapters" | "sections">(
    defaultValues.format === "journey" ? "chapters" : "sections"
  );
  // The chapter a click on the map positions.
  const [mapChapter, setMapChapter] = useState(0);

  const form = useForm<TourFormValues>({
    resolver: zodResolver(tourFormSchema),
    defaultValues,
  });
  const values = useWatch({ control: form.control }) as TourFormValues;

  function prepare(rawValues: TourFormValues) {
    // Day numbers are never typed by the admin: they follow the final chapter/day order.
    let n = 0;
    const next: TourFormValues = {
      ...rawValues,
      sections: withoutEmpty(rawValues.sections),
      hotels: withoutEmpty(rawValues.hotels),
      chapters: withoutEmpty(rawValues.chapters).map((c) => ({ ...c, days: c.days.map((d) => ({ ...d, dayNumber: ++n })) })),
    };
    const dropped = (["sections", "hotels", "chapters"] as const).some((k) => next[k].length < rawValues[k].length);
    if (dropped) toast.info("Les éléments vides n'ont pas été enregistrés.");
    return next;
  }

  // The only fields that can fail validation are on the first tab; without this an error
  // raised while another tab is open would go unseen.
  function onInvalid() {
    setTab("infos");
    return "Vérifiez le nom et le lien (slug) dans l'onglet Informations.";
  }

  const dayCount = values.chapters.reduce((sum, c) => sum + c.days.length, 0);
  const photoCount = [values.image, ...values.images.split(",")].filter((s) => s.trim()).length;
  const publicHref =
    tourId && destination.slug && destination.regionSlug && !defaultValues.hidden
      ? `/fr/destinations/${destination.regionSlug}/${destination.slug}/${defaultValues.slug}`
      : null;
  const activeChapter = Math.min(mapChapter, Math.max(0, values.chapters.length - 1));

  return (
    <LangProvider>
      <EditorFrame
        form={form}
        title={tourId ? values.name || "Modifier le voyage" : "Nouveau voyage"}
        crumbs={[
          { label: "Site web public", href: "/admin/site" },
          { label: "Voyages", href: "/admin/tours" },
          { label: destination.name, href: `/admin/destinations/${destination.id}` },
          { label: tourId ? values.name || "Modifier" : "Nouveau voyage" },
        ]}
        back={{ label: "Voyages", href: "/admin/tours" }}
        publicHref={publicHref}
        tab={tab}
        onTab={setTab}
        tabs={[
          { value: "infos", label: "Informations" },
          { value: "programme", label: `Programme${dayCount > 0 ? ` · ${dayCount} jour${dayCount > 1 ? "s" : ""}` : ""}` },
          { value: "hotels", label: `Hôtels${values.hotels.length > 0 ? ` · ${values.hotels.length}` : ""}` },
          { value: "photos", label: `Photos${photoCount > 0 ? ` · ${photoCount}` : ""}` },
          { value: "map", label: "Carte" },
        ]}
        lang={tab === "infos" || tab === "programme" || tab === "hotels" ? lang : undefined}
        onLang={setLang}
        prepare={prepare}
        save={(next) => (tourId ? updateTour(tourId, next) : createTour(destination.id, next))}
        onInvalid={onInvalid}
        remove={
          tourId
            ? {
                label: "Supprimer le voyage",
                title: "Supprimer définitivement ce voyage ?",
                description:
                  "Le voyage et tout son contenu associé (sections, hôtels, chapitres, jours d'itinéraire) seront supprimés. Cette action est irréversible.",
                run: () => deleteTour(tourId),
                done: "Voyage supprimé",
                href: () => listHref("/admin/tours"),
              }
            : undefined
        }
      >
        <TabsContent value="infos" className="pt-6">
          <TourInfosTab control={form.control} lang={lang} />
        </TabsContent>

        <TabsContent value="programme" className="space-y-4 pt-6">
          <Segmented
            label="Type de programme"
            value={programme}
            onChange={setProgramme}
            options={[
              { value: "chapters", label: `Par étapes (${values.chapters.length})` },
              { value: "sections", label: `Sections (${values.sections.length})` },
            ]}
          />
          {programme === "chapters" ? <ChaptersEditor lang={lang} /> : <SectionsEditor lang={lang} />}
        </TabsContent>

        <TabsContent value="hotels" className="pt-6">
          <HotelsEditor lang={lang} />
        </TabsContent>

        <TabsContent value="photos" className="max-w-4xl space-y-6 pt-6">
          <MediaUploadField control={form.control} name="image" label="Image de couverture" folder="tours" />
          <MediaUploadListField control={form.control} name="images" label="Images de la galerie" folder="tours" />
        </TabsContent>

        <TabsContent value="map" className="max-w-4xl space-y-6 pt-6">
          <MediaUploadField control={form.control} name="mapImage" label="Fond de carte illustré" folder="tours" size="lg" />
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            <li>Format paysage obligatoire (1920×1080 minimum) : l&apos;image couvre toute la largeur de la section.</li>
            <li>Forme du pays et noms de lieux dans la moitié droite : les cartes des jours recouvrent la gauche.</li>
            <li>Noms des étapes imprimés dans l&apos;illustration, avec un espace vide à côté pour le point.</li>
            <li>Ni points, ni épingles, ni lignes d&apos;itinéraire dans l&apos;image : ils sont ajoutés automatiquement.</li>
            <li>Fond uni clair (crème ou sable), sans cadre, boussole ni légende.</li>
          </ul>
          {values.chapters.length > 1 && (
            <Segmented
              label="Étape à placer"
              value={String(activeChapter)}
              onChange={(v) => setMapChapter(Number(v))}
              options={values.chapters.map((c, i) => ({ value: String(i), label: c.title.trim() || `Étape ${i + 1}` }))}
            />
          )}
          <RouteMapEditor
            mapImage={values.mapImage}
            chapters={values.chapters}
            activeIndex={activeChapter}
            onPositionChange={(index, x, y) => {
              form.setValue(`chapters.${index}.mapMarkerX`, Math.round(x), { shouldDirty: true });
              form.setValue(`chapters.${index}.mapMarkerY`, Math.round(y), { shouldDirty: true });
            }}
          />
        </TabsContent>
      </EditorFrame>
    </LangProvider>
  );
}
