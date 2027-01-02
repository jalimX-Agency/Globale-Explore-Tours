"use client";

// The frame shared by every page editor: title, tabs, translation language, and saving.
// Desktop: one bar pinned at the top. Phone: the title scrolls away and Save stays at the bottom.
import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import type { FieldErrors, FieldValues, Path, UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { ArrowLeft, Check, ExternalLink, Trash2 } from "lucide-react";

import { HelpButton } from "@/components/admin/help/help";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Form } from "@/components/admin/ui/form";
import { Tabs, TabsList, TabsTrigger } from "@/components/admin/ui/tabs";
import { AdminBreadcrumb, type BreadcrumbItem } from "@/components/admin/breadcrumb";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { ListLink } from "@/components/admin/list-link";
import { cn } from "@/lib/utils";
import { TRANSLATIONS, type Translation } from "./fields";
import { Segmented } from "./list";
import type { SaveResult } from "./save-result";
import { TOUCH } from "./touch";
import { UnsavedGuard } from "./unsaved-guard";

const SAVE_FAILED = "L'enregistrement n'a pas abouti. Vos modifications sont toujours là : réessayez.";

// The scroll margins keep a focused field clear of the bars pinned at the top and bottom.
const FIELDS =
  "[&_:is(input,textarea)]:scroll-mt-20 [&_:is(input,textarea)]:scroll-mb-28 lg:[&_:is(input,textarea)]:scroll-mt-56 " + TOUCH;

// At least one phone screen tall (less the top bar and the page padding), so a short page keeps Save at the bottom.
const PAGE = "max-lg:flex max-lg:min-h-[calc(100dvh-6rem)] max-lg:flex-col";

function Status({ dirty, pending, saved, idle = "" }: { dirty: boolean; pending: boolean; saved: boolean; idle?: string }) {
  return (
    <p role="status" className="flex items-center gap-2 text-[13px] text-muted-foreground">
      {pending ? "Enregistrement…" : dirty ? (
        <>
          <span aria-hidden className="size-2 rounded-full bg-brand-accent" />
          Non enregistré
        </>
      ) : saved ? (
        <>
          <Check aria-hidden className="size-4 text-money" />
          Enregistré
        </>
      ) : idle}
    </p>
  );
}

export function EditorFrame<T extends FieldValues>({
  form, title, badge, crumbs, back = crumbs.at(-2), publicHref, tabs, tab, onTab, lang, onLang, prepare, save, onInvalid, remove, children,
}: {
  form: UseFormReturn<T>;
  title: string;
  badge?: React.ReactNode;
  crumbs: BreadcrumbItem[];
  /** Where the phone's back link goes; the page above by default. */
  back?: BreadcrumbItem;
  publicHref?: string | null;
  tabs?: { value: string; label: React.ReactNode }[];
  tab?: string;
  onTab?: (tab: string) => void;
  /** Leave `lang` out on a tab with nothing to translate. */
  lang?: Translation;
  onLang?: (lang: Translation) => void;
  /** Last tidying before saving, such as dropping rows left empty. */
  prepare?: (values: T) => T;
  /** Creating redirects to the new page; updating resolves. */
  save: (values: T) => Promise<SaveResult>;
  /** Opens the tab of the first error and says what is wrong. */
  onInvalid: (errors: FieldErrors<T>) => string;
  remove?: { label: string; title: string; description: React.ReactNode; run: () => Promise<void>; done: string; href: () => string };
  children: React.ReactNode;
}) {
  const router = useRouter();
  const element = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { isDirty } = form.formState;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "s" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      element.current?.requestSubmit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // On a phone the tabs scroll sideways: keep the open one in sight, also when an error opened it.
  useEffect(() => {
    const active = element.current?.querySelector<HTMLElement>("[role=tab][data-active]");
    const strip = active?.closest<HTMLElement>("[data-tab-strip]");
    if (!active || !strip) return;
    const tabBox = active.getBoundingClientRect();
    const box = strip.getBoundingClientRect();
    if (tabBox.left < box.left || tabBox.right > box.right) strip.scrollLeft += tabBox.left - box.left - 16;
  }, [tab]);

  function submit(raw: T) {
    if (pending) return;
    setError(null);
    const next = prepare ? prepare(raw) : raw;
    const sent = JSON.stringify(form.getValues());
    startTransition(async () => {
      let result: SaveResult;
      try {
        result = await save(next);
      } catch (err) {
        unstable_rethrow(err); // creating ends with a redirect to the new page, which is not a failure
        setError(SAVE_FAILED);
        return;
      }
      if (result?.error) {
        setError(result.error);
        if (result.field) {
          onTab?.("infos");
          form.setError(result.field as Path<T>, { message: result.error });
          setTimeout(() => form.setFocus(result.field as Path<T>), 50);
        }
        return;
      }
      // Text typed while the save was running stays, and stays marked as not saved.
      const now = form.getValues();
      const typed = JSON.stringify(now) !== sent ? structuredClone(now) : null;
      form.reset(next);
      if (typed) for (const key of Object.keys(typed)) form.setValue(key as Path<T>, typed[key], { shouldDirty: true });
      setSaved(true);
    });
  }

  function confirmRemove() {
    if (!remove) return;
    startTransition(async () => {
      try {
        await remove.run();
      } catch (err) {
        unstable_rethrow(err);
        setRemoving(false);
        setError("La suppression n'a pas abouti. Réessayez.");
        return;
      }
      toast.success(remove.done);
      router.push(remove.href());
    });
  }

  const problem = error && (
    <p role="alert" className="rounded-lg bg-[var(--color-status-danger-soft)] px-3 py-2 text-sm text-[var(--color-status-danger-text)]">
      {error}
    </p>
  );
  const status = { dirty: isDirty, pending: pending && !removing, saved };
  const saveLabel = pending && !removing ? "Enregistrement…" : "Enregistrer";

  const viewLink = (variant: "outline" | "ghost") =>
    publicHref && (
      <a data-slot="button" href={publicHref} target="_blank" rel="noreferrer" className={buttonVariants({ variant })}>
        Voir la page
        <ExternalLink aria-hidden />
      </a>
    );
  const removeButton = remove && (
    <Button type="button" variant="ghost" size="icon" className="max-lg:size-11" aria-label={remove.label} title={remove.label} onClick={() => setRemoving(true)}>
      <Trash2 />
    </Button>
  );

  const body = (
    <>
      <div className="-mx-4 space-y-3 border-b border-line bg-background px-4 sm:-mx-6 sm:px-6 lg:sticky lg:top-0 lg:z-10 lg:-mx-8 lg:px-8 lg:pt-1">
        <div className="max-lg:hidden">
          <AdminBreadcrumb items={crumbs} />
        </div>
        <div className="-mb-1 flex items-center justify-between gap-2 lg:hidden">
          {back?.href && (
            <ListLink href={back.href} className="-mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft aria-hidden className="size-4" />
              {back.label}
            </ListLink>
          )}
          <div className="-mt-3 -mr-2 flex items-center">
            {viewLink("ghost")}
            {removeButton}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex min-w-60 flex-1 flex-wrap items-center gap-3 max-lg:basis-full">
            <h1 className="font-heading text-xl font-medium text-balance uppercase lg:text-2xl">{title}</h1>
            <HelpButton />
            {badge}
          </div>
          <div className="max-lg:hidden">
            <Status {...status} />
          </div>
          <div className="contents max-lg:hidden">
            {removeButton}
            {viewLink("outline")}
          </div>
          <Button type="submit" variant="accent" disabled={pending} title="Ctrl+S" className="max-lg:hidden">
            {saveLabel}
          </Button>
        </div>
        {problem && <div className="max-lg:hidden">{problem}</div>}
        {(tabs || lang) && (
          <div className={cn("flex flex-wrap items-end justify-between gap-x-3 lg:gap-y-3", !tabs && "justify-end pb-3")}>
            {tabs && (
              <div data-tab-strip className="max-lg:-mx-4 max-lg:w-[calc(100%+2rem)] max-lg:overflow-x-auto max-lg:overflow-y-hidden max-lg:px-4 max-lg:[scrollbar-width:none]">
                <TabsList variant="line" className="group-data-horizontal/tabs:w-auto group-data-horizontal/tabs:border-b-0 max-lg:pb-px lg:flex-wrap lg:gap-y-2">
                  {tabs.map((t) => (
                    <TabsTrigger key={t.value} value={t.value} className="max-lg:min-h-11 max-lg:pb-0">
                      {t.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>
            )}
            {lang && onLang && (
              <div className="flex items-center gap-2 max-lg:w-full max-lg:justify-between max-lg:py-2 lg:pb-1.5">
                <span className="text-xs text-muted-foreground">Traduction</span>
                <Segmented
                  label="Langue de traduction"
                  value={lang}
                  onChange={onLang}
                  options={(Object.keys(TRANSLATIONS) as Translation[]).map((value) => ({ value, label: TRANSLATIONS[value].label }))}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">{children}</div>

      <div className="sticky bottom-0 z-20 -mx-4 mt-6 -mb-5 space-y-2 border-t border-line bg-card px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:hidden">
        {problem}
        <div className="flex items-center justify-between gap-3">
          <Status {...status} idle="Aucune modification" />
          <Button type="submit" variant="accent" disabled={pending} className="min-w-40">
            {saveLabel}
          </Button>
        </div>
      </div>
    </>
  );

  return (
    <Form {...form}>
      <form
        ref={element}
        noValidate
        className={FIELDS}
        onSubmit={form.handleSubmit(submit, (errors) => setError(onInvalid(errors)))}
      >
        {tabs ? (
          <Tabs value={tab} onValueChange={(v) => onTab?.(String(v))} className={cn("max-lg:gap-0", PAGE)}>
            {body}
          </Tabs>
        ) : <div className={PAGE}>{body}</div>}
      </form>
      <UnsavedGuard dirty={isDirty} />
      {remove && (
        <ConfirmDialog
          open={removing}
          onCancel={() => setRemoving(false)}
          onConfirm={confirmRemove}
          title={remove.title}
          description={remove.description}
          confirmLabel="Supprimer définitivement"
          pending={pending}
        />
      )}
    </Form>
  );
}
