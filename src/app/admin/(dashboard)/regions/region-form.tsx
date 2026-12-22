"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { Input } from "@/components/admin/ui/input";
import { TabsContent } from "@/components/admin/ui/tabs";
import { FormField, FormItem, FormLabel, FormControl } from "@/components/admin/ui/form";
import { MediaUploadField } from "@/components/admin/media-upload-field";
import { EditorFrame } from "@/components/admin/editor/editor-frame";
import { BiField, type Translation } from "@/components/admin/editor/fields";
import { Empty } from "@/components/admin/editor/list";

import { regionFormSchema, type RegionFormValues } from "./schema";
import { updateRegion } from "./actions";

type RegionDestination = { id: string; name: string; order: number; _count: { tours: number } };

export function RegionForm({
  regionId,
  slug,
  displayName,
  defaultValues,
  destinations,
}: {
  regionId: string;
  slug: string;
  displayName: string;
  defaultValues: RegionFormValues;
  destinations: RegionDestination[];
}) {
  const [tab, setTab] = useState("infos");
  const [lang, setLang] = useState<Translation>("en");
  const form = useForm<RegionFormValues>({ resolver: zodResolver(regionFormSchema), defaultValues });

  return (
    <EditorFrame
      form={form}
      title={displayName}
      crumbs={[
        { label: "Site web public", href: "/admin/site" },
        { label: "Régions", href: "/admin/regions" },
        { label: displayName },
      ]}
      publicHref={`/fr/destinations/${slug}`}
      tab={tab}
      onTab={setTab}
      tabs={[
        { value: "infos", label: "Informations" },
        { value: "countries", label: `Pays${destinations.length > 0 ? ` · ${destinations.length}` : ""}` },
      ]}
      lang={tab === "infos" ? lang : undefined}
      onLang={setLang}
      save={(next) => updateRegion(regionId, next)}
      onInvalid={() => {
        setTab("infos");
        return "Le titre de la page est requis en français.";
      }}
    >
      <TabsContent value="infos" className="max-w-4xl space-y-5 pt-6">
        <BiField control={form.control} name="heading" label="Titre de la page" lang={lang} required />
        <BiField control={form.control} name="intro" label="Introduction" lang={lang} multiline />
        <BiField control={form.control} name="introMore" label="Introduction détaillée" lang={lang} multiline />
        <MediaUploadField
          control={form.control}
          name="heroImage"
          label="Image ou vidéo affichée en haut de la page"
          folder="regions"
          allowVideo
          size="lg"
        />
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
      </TabsContent>

      <TabsContent value="countries" className="max-w-4xl pt-6">
        <div className="rounded-lg border border-line">
          {destinations.length === 0 ? (
            <Empty>Aucun pays dans cette région pour l&apos;instant.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {destinations.map((d) => (
                <li key={d.id}>
                  <Link href={`/admin/destinations/${d.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-sunken">
                    <span className="text-sm font-semibold">{d.name}</span>
                    <span className="text-sm text-muted-foreground tabular-nums">
                      {d._count.tours} voyage{d._count.tours > 1 ? "s" : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </TabsContent>
    </EditorFrame>
  );
}
