"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Plus, Trash2 } from "lucide-react";

import { listHref } from "@/components/admin/list-params";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/admin/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/admin/ui/form";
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
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { useUnsavedGuard } from "@/components/admin/editor/use-unsaved-guard";
import { withoutEmpty } from "@/components/admin/editor/without-empty";
import { BiField, TextField, TRANSLATIONS, type Translation } from "@/components/admin/editor/fields";
import { Empty, Segmented } from "@/components/admin/editor/list";

import { destinationFormSchema, type DestinationFormValues } from "./schema";
import { createDestination, updateDestination, deleteDestination } from "./actions";
import { BlocksEditor, TeamEditor, FaqEditor, type BlockName } from "./destination-lists";

type RegionOption = { regionSlug: string; region: string; regionEn: string; regionEs: string };
type RelatedTour = { id: string; name: string; price: number; featured: boolean };

export function DestinationForm({
  destinationId,
  defaultValues,
  regionOptions,
  relatedTours = [],
}: {
  destinationId?: string;
  defaultValues: DestinationFormValues;
  regionOptions: RegionOption[];
  relatedTours?: RelatedTour[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState("infos");
  const [lang, setLang] = useState<Translation>("en");
  const [block, setBlock] = useState<BlockName>("seeAndDoBlocks");

  const form = useForm<DestinationFormValues>({
    resolver: zodResolver(destinationFormSchema),
    defaultValues,
  });
  const { isDirty } = form.formState;
  useUnsavedGuard(isDirty);
  const values = useWatch({ control: form.control }) as DestinationFormValues;

  function onSubmit(raw: DestinationFormValues) {
    const next: DestinationFormValues = {
      ...raw,
      seeAndDoBlocks: withoutEmpty(raw.seeAndDoBlocks),
      bestOfBlocks: withoutEmpty(raw.bestOfBlocks),
      clientLovedBlocks: withoutEmpty(raw.clientLovedBlocks),
      faqs: withoutEmpty(raw.faqs),
    };
    const dropped = (["seeAndDoBlocks", "bestOfBlocks", "clientLovedBlocks", "faqs"] as const).some((k) => next[k].length < raw[k].length);
    if (dropped) toast.info("Les éléments vides n'ont pas été enregistrés.");
    startTransition(async () => {
      try {
        if (destinationId) {
          await updateDestination(destinationId, next);
          form.reset(next);
          toast.success("Modifications enregistrées");
        } else {
          await createDestination(next);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Une erreur est survenue lors de l'enregistrement");
      }
    });
  }

  // An error on a tab that is not open would go unseen: go to it and say what is wrong.
  function onInvalid(errors: object) {
    const onlyTeam = Object.keys(errors).every((key) => key === "teamMembers");
    setTab(onlyTeam ? "team" : "infos");
    toast.error(
      onlyTeam
        ? "Un membre de l'équipe n'a pas de nom."
        : "Vérifiez le nom, le lien (slug) et la région dans l'onglet Informations."
    );
  }

  function onDelete() {
    if (!destinationId) return;
    startTransition(async () => {
      try {
        await deleteDestination(destinationId);
        toast.success("Destination supprimée");
        router.push(listHref("/admin/destinations"));
      } catch {
        toast.error("Impossible de supprimer la destination");
      }
    });
  }

  const blocks: { value: BlockName; label: string }[] = [
    { value: "seeAndDoBlocks", label: `À voir et à faire (${values.seeAndDoBlocks.length})` },
    { value: "bestOfBlocks", label: `Le meilleur de « ${values.name || "la destination"} » (${values.bestOfBlocks.length})` },
    { value: "clientLovedBlocks", label: `Adorées par nos voyageurs (${values.clientLovedBlocks.length})` },
  ];
  const blockCount = values.seeAndDoBlocks.length + values.bestOfBlocks.length + values.clientLovedBlocks.length;
  const count = (n: number) => (n > 0 ? ` · ${n}` : "");
  const publicHref = destinationId
    ? `/fr/destinations/${defaultValues.regionSlug}/${defaultValues.slug}`
    : null;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit, onInvalid)}>
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
          <div className="-mx-4 space-y-3 border-b border-line bg-background px-4 pt-1 lg:sticky lg:top-0 lg:z-10 lg:-mx-8 lg:px-8">
            <AdminBreadcrumb
              items={[
                { label: "Site web public", href: "/admin/site" },
                { label: "Destinations", href: "/admin/destinations" },
                { label: destinationId ? values.name || "Modifier" : "Nouvelle destination" },
              ]}
            />
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="min-w-60 flex-1 font-heading text-2xl font-medium text-balance uppercase">
                {destinationId ? values.name || "Modifier la destination" : "Nouvelle destination"}
              </h1>
              <span role="status" className="text-xs text-muted-foreground">
                {isDirty ? "Modifications non enregistrées" : ""}
              </span>
              {destinationId && (
                <AlertDialog>
                  <AlertDialogTrigger
                    render={<Button type="button" variant="ghost" size="icon" aria-label="Supprimer la destination" />}
                  >
                    <Trash2 />
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Supprimer définitivement cette destination ?</AlertDialogTitle>
                      <AlertDialogDescription>
                        La destination et tout son contenu associé (blocs de contenu, équipe, questions fréquentes)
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
                <TabsTrigger value="content">Contenu{count(blockCount)}</TabsTrigger>
                <TabsTrigger value="team">Équipe{count(values.teamMembers.length)}</TabsTrigger>
                <TabsTrigger value="faqs">FAQ{count(values.faqs.length)}</TabsTrigger>
                {destinationId && <TabsTrigger value="tours">Voyages{count(relatedTours.length)}</TabsTrigger>}
              </TabsList>
              {tab !== "tours" && (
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

          <TabsContent value="infos" className="max-w-4xl space-y-5 pt-6">
            <BiField control={form.control} name="name" label="Nom" lang={lang} required />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField control={form.control} name="slug" label="Lien (slug)" placeholder="maroc" required />
              <FormField
                control={form.control}
                name="regionSlug"
                render={({ field }) => (
                  <FormItem className="content-start">
                    <FormLabel>
                      Région <span className="text-brand-accent">*</span>
                    </FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={(value) => {
                        const opt = regionOptions.find((r) => r.regionSlug === value);
                        if (!opt) return;
                        form.setValue("regionSlug", opt.regionSlug, { shouldValidate: true, shouldDirty: true });
                        form.setValue("region", opt.region, { shouldDirty: true });
                        form.setValue("regionEn", opt.regionEn, { shouldDirty: true });
                        form.setValue("regionEs", opt.regionEs, { shouldDirty: true });
                      }}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Choisir une région">
                            {regionOptions.find((r) => r.regionSlug === field.value)?.region}
                          </SelectValue>
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {regionOptions.map((opt) => (
                          <SelectItem key={opt.regionSlug} value={opt.regionSlug}>
                            {opt.region}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <BiField control={form.control} name="description" label="Description courte" lang={lang} multiline />
            <BiField control={form.control} name="overviewHeading" label="Titre de la présentation" lang={lang} />
            <BiField control={form.control} name="descriptionMore" label="Description détaillée" lang={lang} multiline />
            <MediaUploadField
              control={form.control}
              name="heroImage"
              label="Image ou vidéo affichée en haut de la page"
              folder="destinations"
              allowVideo
              size="lg"
            />
            <div className="flex flex-wrap items-end gap-6">
              <FormField
                control={form.control}
                name="order"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ordre d&apos;affichage</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        {...field}
                        onChange={(e) => field.onChange(e.target.valueAsNumber || 0)}
                        className="w-28"
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="featured"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center gap-2 space-y-0 pb-2">
                    <FormControl>
                      <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                    <FormLabel className="font-normal">Mise en avant</FormLabel>
                  </FormItem>
                )}
              />
            </div>
          </TabsContent>

          {/* Same order as the public destination page (CountryPageClient.tsx). */}
          <TabsContent value="content" className="space-y-4 pt-6">
            <Segmented label="Bloc de la page" value={block} onChange={setBlock} options={blocks} />
            <BlocksEditor key={block} name={block} lang={lang} />
          </TabsContent>

          <TabsContent value="team" className="pt-6">
            <TeamEditor lang={lang} />
          </TabsContent>

          <TabsContent value="faqs" className="pt-6">
            <FaqEditor lang={lang} />
          </TabsContent>

          {destinationId && (
            <TabsContent value="tours" className="max-w-4xl space-y-4 pt-6">
              <Button
                render={<Link href={`/admin/tours/new?destinationId=${destinationId}`} />}
                nativeButton={false}
                variant="outline"
                size="sm"
              >
                <Plus />
                Nouveau voyage
              </Button>
              <div className="rounded-lg border border-line">
                {relatedTours.length === 0 ? (
                  <Empty>Aucun voyage dans cette destination. Créez le premier.</Empty>
                ) : (
                  <ul className="divide-y divide-line">
                    {relatedTours.map((tour) => (
                      <li key={tour.id}>
                        <Link
                          href={`/admin/tours/${tour.id}`}
                          className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-sunken"
                        >
                          <span className="text-sm font-semibold">{tour.name}</span>
                          <span className="text-sm text-muted-foreground tabular-nums">{tour.price} €</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </TabsContent>
          )}
        </Tabs>
      </form>
    </Form>
  );
}
