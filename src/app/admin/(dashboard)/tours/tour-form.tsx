"use client";

import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Trash2 } from "lucide-react";

import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/admin/ui/tabs";
import { Form } from "@/components/admin/ui/form";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/admin/ui/alert-dialog";

import { MediaUploadField } from "@/components/admin/media-upload-field";
import { MediaUploadListField } from "@/components/admin/media-upload-list-field";
import { LangProvider } from "@/components/admin/lang-context";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { useUnsavedGuard } from "@/components/admin/editor/use-unsaved-guard";
import { withoutEmpty } from "@/components/admin/editor/without-empty";

import { tourFormSchema, type TourFormValues } from "./schema";
import { createTour, updateTour, deleteTour } from "./actions";
import { RouteMapEditor } from "./route-map-editor";
import { TourInfosTab } from "./tour-infos-tab";
import { ChaptersEditor, SectionsEditor, HotelsEditor } from "./tour-lists";
import { TRANSLATIONS, type Translation } from "@/components/admin/editor/fields";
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
  const router = useRouter();
  const [pending, startTransition] = useTransition();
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
  const { isDirty } = form.formState;
  useUnsavedGuard(isDirty);
  const values = useWatch({ control: form.control }) as TourFormValues;

  function onSubmit(rawValues: TourFormValues) {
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
    startTransition(async () => {
      try {
        if (tourId) {
          await updateTour(tourId, next);
          form.reset(next);
          toast.success("Modifications enregistrées");
        } else {
          await createTour(destination.id, next);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Une erreur est survenue lors de l'enregistrement");
      }
    });
  }

  // The only fields that can fail validation are on the first tab; without this an error
  // raised while another tab is open would go unseen.
  function onInvalid() {
    setTab("infos");
    toast.error("Vérifiez le nom et le lien (slug) dans l'onglet Informations.");
  }

  function onDelete() {
    if (!tourId) return;
    startTransition(async () => {
      try {
        await deleteTour(tourId);
        toast.success("Voyage supprimé");
        router.push(`/admin/destinations/${destination.id}`);
      } catch {
        toast.error("Impossible de supprimer le voyage");
      }
    });
  }

  const dayCount = values.chapters.reduce((sum, c) => sum + c.days.length, 0);
  const photoCount = [values.image, ...values.images.split(",")].filter((s) => s.trim()).length;
  const publicHref =
    tourId && destination.slug && destination.regionSlug && !defaultValues.hidden
      ? `/fr/destinations/${destination.regionSlug}/${destination.slug}/${defaultValues.slug}`
      : null;
  const activeChapter = Math.min(mapChapter, Math.max(0, values.chapters.length - 1));

  return (
    <Form {...form}>
      <LangProvider>
        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)}>
          <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
            <div className="-mx-4 space-y-3 border-b border-line bg-background px-4 pt-1 lg:sticky lg:top-0 lg:z-10 lg:-mx-8 lg:px-8">
              <AdminBreadcrumb
                items={[
                  { label: "Site web public", href: "/admin/site" },
                  { label: "Destinations", href: "/admin/destinations" },
                  { label: destination.name, href: `/admin/destinations/${destination.id}` },
                  { label: tourId ? values.name || "Modifier" : "Nouveau voyage" },
                ]}
              />
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="min-w-60 flex-1 font-heading text-2xl font-medium text-balance uppercase">
                  {tourId ? values.name || "Modifier le voyage" : "Nouveau voyage"}
                </h1>
                <span role="status" className="text-xs text-muted-foreground">
                  {isDirty ? "Modifications non enregistrées" : ""}
                </span>
                {tourId && (
                  <AlertDialog>
                    <AlertDialogTrigger
                      render={<Button type="button" variant="ghost" size="icon" aria-label="Supprimer le voyage" />}
                    >
                      <Trash2 />
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Supprimer définitivement ce voyage ?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Le voyage et tout son contenu associé (sections, hôtels, chapitres, jours d&apos;itinéraire)
                          seront supprimés. Cette action est irréversible.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Annuler</AlertDialogCancel>
                        <AlertDialogAction onClick={onDelete}>Supprimer définitivement</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
                {publicHref && (
                  <a href={publicHref} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
                    Voir la page
                    <ExternalLink />
                  </a>
                )}
                <Button type="submit" variant="accent" disabled={pending}>
                  {pending ? "Enregistrement..." : "Enregistrer"}
                </Button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <TabsList variant="line" className="flex-wrap gap-y-2 group-data-horizontal/tabs:w-auto group-data-horizontal/tabs:border-b-0">
                  <TabsTrigger value="infos">Informations</TabsTrigger>
                  <TabsTrigger value="programme">
                    Programme{dayCount > 0 && ` · ${dayCount} jour${dayCount > 1 ? "s" : ""}`}
                  </TabsTrigger>
                  <TabsTrigger value="hotels">Hôtels{values.hotels.length > 0 && ` · ${values.hotels.length}`}</TabsTrigger>
                  <TabsTrigger value="photos">Photos{photoCount > 0 && ` · ${photoCount}`}</TabsTrigger>
                  <TabsTrigger value="map">Carte</TabsTrigger>
                </TabsList>
                {(tab === "infos" || tab === "programme" || tab === "hotels") && (
                  <div className="flex items-center gap-2 pb-1.5">
                    <span className="text-xs text-muted-foreground">Traduction</span>
                    <Segmented
                      label="Langue de traduction"
                      value={lang}
                      onChange={setLang}
                      options={(Object.keys(TRANSLATIONS) as Translation[]).map((value) => ({
                        value,
                        label: TRANSLATIONS[value].label,
                      }))}
                    />
                  </div>
                )}
              </div>
            </div>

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
          </Tabs>
        </form>
      </LangProvider>
    </Form>
  );
}
