"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus } from "lucide-react";

import { listHref } from "@/components/admin/list-params";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { TabsContent } from "@/components/admin/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";
import { FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/admin/ui/form";

import { MediaUploadField } from "@/components/admin/media-upload-field";
import { EditorFrame } from "@/components/admin/editor/editor-frame";
import { withoutEmpty } from "@/components/admin/editor/without-empty";
import { BiField, TextField, type Translation } from "@/components/admin/editor/fields";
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
  const [tab, setTab] = useState("infos");
  const [lang, setLang] = useState<Translation>("en");
  const [block, setBlock] = useState<BlockName>("seeAndDoBlocks");

  const form = useForm<DestinationFormValues>({
    resolver: zodResolver(destinationFormSchema),
    defaultValues,
  });
  const values = useWatch({ control: form.control }) as DestinationFormValues;

  function prepare(raw: DestinationFormValues) {
    const next: DestinationFormValues = {
      ...raw,
      seeAndDoBlocks: withoutEmpty(raw.seeAndDoBlocks),
      bestOfBlocks: withoutEmpty(raw.bestOfBlocks),
      clientLovedBlocks: withoutEmpty(raw.clientLovedBlocks),
      faqs: withoutEmpty(raw.faqs),
    };
    const dropped = (["seeAndDoBlocks", "bestOfBlocks", "clientLovedBlocks", "faqs"] as const).some((k) => next[k].length < raw[k].length);
    if (dropped) toast.info("Les éléments vides n'ont pas été enregistrés.");
    return next;
  }

  // An error on a tab that is not open would go unseen: go to it and say what is wrong.
  function onInvalid(errors: object) {
    const onlyTeam = Object.keys(errors).every((key) => key === "teamMembers");
    setTab(onlyTeam ? "team" : "infos");
    return onlyTeam
      ? "Un membre de l'équipe n'a pas de nom."
      : "Vérifiez le nom, le lien (slug) et la région dans l'onglet Informations.";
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
    <EditorFrame
      form={form}
      title={destinationId ? values.name || "Modifier la destination" : "Nouvelle destination"}
      crumbs={[
        { label: "Site web public", href: "/admin/site" },
        { label: "Destinations", href: "/admin/destinations" },
        { label: destinationId ? values.name || "Modifier" : "Nouvelle destination" },
      ]}
      publicHref={publicHref}
      tab={tab}
      onTab={setTab}
      tabs={[
        { value: "infos", label: "Informations" },
        { value: "content", label: `Contenu${count(blockCount)}` },
        { value: "team", label: `Équipe${count(values.teamMembers.length)}` },
        { value: "faqs", label: `FAQ${count(values.faqs.length)}` },
        ...(destinationId ? [{ value: "tours", label: `Voyages${count(relatedTours.length)}` }] : []),
      ]}
      lang={tab === "tours" ? undefined : lang}
      onLang={setLang}
      prepare={prepare}
      save={(next) => (destinationId ? updateDestination(destinationId, next) : createDestination(next))}
      onInvalid={onInvalid}
      remove={
        destinationId
          ? {
              label: "Supprimer la destination",
              title: "Supprimer définitivement cette destination ?",
              description:
                "La destination et tout son contenu associé (blocs de contenu, équipe, questions fréquentes) seront supprimés. Cette action est irréversible.",
              run: () => deleteDestination(destinationId),
              done: "Destination supprimée",
              href: () => listHref("/admin/destinations"),
            }
          : undefined
      }
    >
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
                      <span className="shrink-0 text-sm whitespace-nowrap text-muted-foreground tabular-nums">{tour.price} €</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </TabsContent>
      )}
    </EditorFrame>
  );
}
