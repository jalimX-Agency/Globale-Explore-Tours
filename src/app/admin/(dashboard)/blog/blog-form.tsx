"use client";

import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { listHref } from "@/components/admin/list-params";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/admin/ui/form";

import { MediaUploadField } from "@/components/admin/media-upload-field";
import { EditorFrame } from "@/components/admin/editor/editor-frame";
import { BiField, TextField, TRANSLATIONS, type Translation } from "@/components/admin/editor/fields";
import { Segmented } from "@/components/admin/editor/list";

import { blogPostFormSchema, type BlogPostFormValues } from "./schema";
import { createBlogPost, updateBlogPost, deleteBlogPost } from "./actions";

const slugify = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

// The article as a reader would see it, roughly. The frame is fully sandboxed: scripts in the
// HTML never run inside the admin session.
function Preview({ html, title }: { html: string; title: string }) {
  if (!html.trim()) {
    return (
      <p className="min-h-96 rounded-lg border border-dashed border-input p-4 text-sm text-muted-foreground">
        Pas encore de contenu.
      </p>
    );
  }
  return (
    <iframe
      title={title}
      sandbox=""
      srcDoc={`<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:16px 20px;font:16px/1.65 system-ui,sans-serif;color:#1f1b1b}img,video{max-width:100%;height:auto}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:6px 10px}</style>${html}`}
      className="h-[32rem] w-full rounded-lg border border-line bg-white"
    />
  );
}

export function BlogForm({
  postId,
  defaultValues,
  categories = [],
}: {
  postId?: string;
  defaultValues: BlogPostFormValues;
  categories?: string[];
}) {
  const [lang, setLang] = useState<Translation>("en");
  const [view, setView] = useState<"write" | "preview">("write");

  const form = useForm<BlogPostFormValues>({
    resolver: zodResolver(blogPostFormSchema),
    defaultValues,
  });
  const values = useWatch({ control: form.control }) as BlogPostFormValues;
  const t = TRANSLATIONS[lang];
  const translatedName = `content${t.suffix}` as const;

  // On a new article the link follows the title until the admin writes their own.
  const autoSlug = useRef("");
  useEffect(() => {
    if (postId || form.getValues("slug") !== autoSlug.current) return;
    autoSlug.current = slugify(values.title);
    form.setValue("slug", autoSlug.current, { shouldDirty: values.title !== "" });
  }, [values.title, postId, form]);

  return (
    <EditorFrame
      form={form}
      title={postId ? values.title || "Modifier l'article" : "Nouvel article"}
      crumbs={[
        { label: "Site web public", href: "/admin/site" },
        { label: "Blog", href: "/admin/blog" },
        { label: postId ? values.title || "Modifier" : "Nouvel article" },
      ]}
      publicHref={postId ? `/fr/blog/${defaultValues.slug}` : null}
      lang={lang}
      onLang={setLang}
      save={(next) => (postId ? updateBlogPost(postId, next) : createBlogPost(next))}
      onInvalid={(errors) => Object.values(errors)[0]?.message?.toString() ?? "Vérifiez les champs de l'article."}
      remove={
        postId
          ? {
              label: "Supprimer l'article",
              title: "Supprimer définitivement cet article ?",
              description: "Cette action est irréversible.",
              run: () => deleteBlogPost(postId),
              done: "Article supprimé",
              href: () => listHref("/admin/blog"),
            }
          : undefined
      }
    >
      <div className="flex flex-col gap-8 pt-6 xl:flex-row">
        <div className="min-w-0 flex-1 space-y-5">
          <BiField control={form.control} name="title" label="Titre" lang={lang} required />
          <BiField control={form.control} name="excerpt" label="Résumé" lang={lang} multiline />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <h2 className="font-heading text-lg font-medium uppercase">Contenu</h2>
            <Segmented
              label="Affichage du contenu"
              value={view}
              onChange={setView}
              options={[
                { value: "write", label: "Écrire" },
                { value: "preview", label: "Aperçu" },
              ]}
            />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {(["content", translatedName] as const).map((name) => {
              const label = `Contenu (${name === "content" ? "français" : t.name})`;
              return view === "preview" ? (
                <div key={name} className="space-y-2">
                  <p className="text-sm font-medium">{label}</p>
                  <Preview title={label} html={values[name]} />
                </div>
              ) : (
                <FormField
                  key={name}
                  control={form.control}
                  name={name}
                  render={({ field }) => (
                    <FormItem className="content-start">
                      <FormLabel>{label}, en HTML</FormLabel>
                      <FormControl>
                        <Textarea
                          {...field}
                          placeholder={name === "content" ? "<p>...</p>" : "À traduire"}
                          className="h-[32rem] field-sizing-fixed font-mono text-xs"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              );
            })}
          </div>
        </div>

        <aside aria-label="Paramètres de l'article" className="space-y-4 xl:w-72 xl:shrink-0 xl:border-l xl:border-line xl:pl-6">
          <MediaUploadField control={form.control} name="image" label="Image de couverture" folder="blog" />
          <FormField
            control={form.control}
            name="category"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Catégorie</FormLabel>
                <FormControl>
                  <Input {...field} list="blog-category-options" />
                </FormControl>
                <datalist id="blog-category-options">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </FormItem>
            )}
          />
          <TextField control={form.control} name="author" label="Auteur" />
          <TextField control={form.control} name="slug" label="Lien (slug)" placeholder="conseils-voyage-maroc" required />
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
          <FormField
            control={form.control}
            name="featured"
            render={({ field }) => (
              <FormItem className="flex flex-row items-center gap-2 space-y-0">
                <FormControl>
                  <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                </FormControl>
                <FormLabel className="font-normal">Mise en avant</FormLabel>
              </FormItem>
            )}
          />
        </aside>
      </div>
    </EditorFrame>
  );
}
