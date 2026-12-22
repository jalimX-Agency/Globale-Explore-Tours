"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Trash2 } from "lucide-react";

import { listHref } from "@/components/admin/list-params";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { Checkbox } from "@/components/admin/ui/checkbox";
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
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [lang, setLang] = useState<Translation>("en");
  const [view, setView] = useState<"write" | "preview">("write");

  const form = useForm<BlogPostFormValues>({
    resolver: zodResolver(blogPostFormSchema),
    defaultValues,
  });
  const { isDirty } = form.formState;
  useUnsavedGuard(isDirty);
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

  function onSubmit(next: BlogPostFormValues) {
    startTransition(async () => {
      try {
        if (postId) {
          await updateBlogPost(postId, next);
          form.reset(next);
          toast.success("Modifications enregistrées");
        } else {
          await createBlogPost(next);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Une erreur est survenue lors de l'enregistrement");
      }
    });
  }

  function onDelete() {
    if (!postId) return;
    startTransition(async () => {
      try {
        await deleteBlogPost(postId);
        toast.success("Article supprimé");
        router.push(listHref("/admin/blog"));
      } catch {
        toast.error("Impossible de supprimer l'article");
      }
    });
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit, (errors) =>
          toast.error(Object.values(errors)[0]?.message ?? "Vérifiez les champs de l'article.")
        )}
      >
        <div className="-mx-4 space-y-3 border-b border-line bg-background px-4 pt-1 pb-3 lg:sticky lg:top-0 lg:z-10 lg:-mx-8 lg:px-8">
          <AdminBreadcrumb
            items={[
              { label: "Site web public", href: "/admin/site" },
              { label: "Blog", href: "/admin/blog" },
              { label: postId ? values.title || "Modifier" : "Nouvel article" },
            ]}
          />
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="min-w-60 flex-1 font-heading text-2xl font-medium text-balance uppercase">
              {postId ? values.title || "Modifier l'article" : "Nouvel article"}
            </h1>
            <span role="status" className="text-xs text-muted-foreground">
              {isDirty ? "Modifications non enregistrées" : ""}
            </span>
            {postId && (
              <AlertDialog>
                <AlertDialogTrigger
                  render={<Button type="button" variant="ghost" size="icon" aria-label="Supprimer l'article" />}
                >
                  <Trash2 />
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Supprimer définitivement cet article ?</AlertDialogTitle>
                    <AlertDialogDescription>Cette action est irréversible.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Annuler</AlertDialogCancel>
                    <AlertDialogAction onClick={onDelete}>Supprimer définitivement</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
            {postId && (
              <a
                href={`/fr/blog/${defaultValues.slug}`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "outline" })}
              >
                Voir la page
                <ExternalLink />
              </a>
            )}
            <Button type="submit" variant="accent" disabled={pending}>
              {pending ? "Enregistrement..." : "Enregistrer"}
            </Button>
          </div>
          <div className="flex items-center justify-end gap-2">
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
        </div>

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
      </form>
    </Form>
  );
}
