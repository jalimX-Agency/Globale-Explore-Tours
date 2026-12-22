"use client";

import { useId, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ChevronDown, ExternalLink, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/admin/ui/alert-dialog";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { Chip } from "@/components/admin/ds/chip";
import { Fold } from "@/components/admin/crm/fold";
import { InlineEditor, Label } from "@/components/admin/crm/inline-editor";
import { cn } from "@/lib/utils";
import { createTopic, deleteTopic, importDefaultTopics, moveTopic, requeueTopic, updateTopic } from "./actions";

export type TopicRow = {
  id: string;
  slug: string;
  title: string;
  notes: string;
  status: string;
  lastReport: string;
  lastRunAt: Date | null;
  publishedAt: Date | null;
};

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

const formatDate = (date: Date) => new Date(date).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

type Draft = { title: string; slug: string; notes: string };
const EMPTY: Draft = { title: "", slug: "", notes: "" };
const KEYS = ["title", "slug", "notes"] as const;

// 40px targets and 16px text on a phone (smaller text makes iOS zoom into the field).
const TOUCH = "max-md:[&_:is(input,textarea)]:text-base max-md:[&_input]:h-11 max-md:[&_[data-slot=button]]:min-h-10 max-md:[&_[data-slot=button]]:min-w-10";

export function PlanningClient({ topics }: { topics: TopicRow[] }) {
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);
  const [showPublished, setShowPublished] = useState(false);
  const [deleting, setDeleting] = useState<TopicRow | null>(null);
  const addPanel = useId();
  const publishedPanel = useId();
  const addToggle = useRef<HTMLButtonElement>(null);
  const addForm = useRef<HTMLFormElement>(null);

  const failed = topics.filter((t) => t.status === "failed" || t.status === "skipped");
  const published = topics
    .filter((t) => t.status === "published")
    .sort((a, b) => (b.publishedAt ? new Date(b.publishedAt).getTime() : 0) - (a.publishedAt ? new Date(a.publishedAt).getTime() : 0));
  const planned = topics.filter((t) => !failed.includes(t) && !published.includes(t));

  function run(action: () => Promise<unknown>, success?: string) {
    if (pending) return;
    startTransition(async () => {
      try {
        await action();
        if (success) toast.success(success);
      } catch (err) {
        unstable_rethrow(err);
        toast.error("L'action n'a pas abouti. Réessayez.");
      }
    });
  }

  function openAdd() {
    setAdding(true);
    requestAnimationFrame(() => addForm.current?.querySelector<HTMLElement>("input")?.focus());
  }
  function closeAdd() {
    setAdding(false);
    addToggle.current?.focus({ preventScroll: true });
  }

  const item = (topic: TopicRow, extra: { number?: number; first?: boolean; last?: boolean } = {}) => (
    <TopicItem key={topic.id} topic={topic} pending={pending} run={run} onDelete={() => setDeleting(topic)} {...extra} />
  );

  return (
    <div className={cn("space-y-6", TOUCH)}>
      {failed.length > 0 && (
        <section className="space-y-3" aria-labelledby="a-revoir">
          <h2 id="a-revoir" className="font-display text-lg leading-none font-medium">À revoir ({failed.length})</h2>
          <ul className={LIST}>{failed.map((t) => item(t))}</ul>
        </section>
      )}

      <section className="space-y-3" aria-labelledby="a-venir">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="a-venir" className="font-display text-lg leading-none font-medium">À venir ({planned.length})</h2>
          <Button
            ref={addToggle}
            type="button"
            variant={adding ? "outline" : "accent"}
            aria-expanded={adding}
            aria-controls={addPanel}
            onClick={adding ? closeAdd : openAdd}
          >
            {adding ? "Fermer" : <><Plus aria-hidden />Ajouter un sujet</>}
          </Button>
        </div>

        <Fold open={adding} id={addPanel}>
          <AddTopic formRef={addForm} onClose={closeAdd} />
        </Fold>

        {planned.length > 0 ? (
          <ol className={LIST}>
            {planned.map((t, i) => item(t, { number: i + 1, first: i === 0, last: i === planned.length - 1 }))}
          </ol>
        ) : (
          <div className="space-y-3 rounded-xl border border-dashed border-line-strong p-8 text-center text-sm text-muted-foreground">
            <p>Aucun sujet à venir : rien ne sera publié demain.</p>
            {topics.length === 0 && (
              <Button
                variant="outline"
                disabled={pending}
                onClick={() => run(async () => toast.success(`${await importDefaultTopics()} sujets importés`))}
              >
                Importer les sujets de départ
              </Button>
            )}
          </div>
        )}
      </section>

      {published.length > 0 && (
        <section>
          <h2>
            <button
              type="button"
              aria-expanded={showPublished}
              aria-controls={publishedPanel}
              onClick={() => setShowPublished((v) => !v)}
              className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 text-left hover:bg-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="font-display text-lg leading-none font-medium">Publiés ({published.length})</span>
              <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", showPublished && "rotate-180")} aria-hidden />
            </button>
          </h2>
          <Fold open={showPublished} id={publishedPanel}>
            <ul className={cn(LIST, "mt-3")}>{published.map((t) => item(t))}</ul>
          </Fold>
        </section>
      )}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce sujet ?</AlertDialogTitle>
            <AlertDialogDescription>
              « {deleting?.title} » sera retiré du planning.
              {deleting?.status === "published" && " L'article publié reste en ligne."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const id = deleting?.id;
                setDeleting(null);
                if (id) run(() => deleteTopic(id), "Sujet supprimé");
              }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const LIST = "divide-y divide-line rounded-xl border border-line bg-card";

function TopicItem({ topic, number, first, last, pending, run, onDelete }: {
  topic: TopicRow;
  /** Its place in the queue; only upcoming topics have one, and only they can be moved. */
  number?: number;
  first?: boolean;
  last?: boolean;
  pending: boolean;
  run: (action: () => Promise<unknown>, success?: string) => void;
  onDelete: () => void;
}) {
  const start: Draft = { title: topic.title, slug: topic.slug, notes: topic.notes };
  const [draft, setDraft] = useState(start);
  const changed = KEYS.filter((k) => draft[k].trim() !== start[k].trim());
  const movable = number !== undefined;
  const isPublished = topic.status === "published";

  return (
    <li className="px-4 py-3">
      <InlineEditor
        stacked
        editLabel={`Modifier « ${topic.title} »`}
        savedLabel="Enregistré"
        version={topic}
        dirty={changed.length > 0}
        changed={changed}
        onOpen={() => setDraft(start)}
        save={() => updateTopic(topic.id, draft)}
        head={
          <div className="flex gap-3 pt-1">
            {movable && <span className="w-5 shrink-0 text-right text-sm text-muted-foreground tabular-nums">{number}</span>}
            <div className="min-w-0 space-y-1">
              <p data-fact="title" className="text-[15px] leading-snug font-medium">{topic.title}</p>
              {first && <Chip tone="info">Prochain article</Chip>}
              {topic.status === "failed" && <Chip tone="problem">Échec</Chip>}
              {topic.status === "skipped" && <Chip>Ignoré</Chip>}
              {topic.publishedAt ? (
                <p className="text-[13px] text-muted-foreground">Publié le {formatDate(topic.publishedAt)}</p>
              ) : (
                topic.lastRunAt && <p className="text-[13px] text-muted-foreground">Dernier essai le {formatDate(topic.lastRunAt)}</p>
              )}
            </div>
          </div>
        }
        chip={
          <div className="ml-auto flex items-center gap-1">
            {isPublished && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Voir l'article « ${topic.title} »`}
                title="Voir l'article"
                render={<a href={`/fr/blog/${topic.slug}`} target="_blank" rel="noopener noreferrer" />}
                nativeButton={false}
              >
                <ExternalLink aria-hidden />
              </Button>
            )}
            {!movable && !isPublished && (
              <Button variant="outline" size="sm" aria-disabled={pending} onClick={() => run(() => requeueTopic(topic.id), "Sujet remis à venir")}>
                <RotateCcw aria-hidden />
                Remettre à venir
              </Button>
            )}
            {movable && (
              <>
                {/* aria-disabled while saving, so the keyboard stays on the button between two moves */}
                <Button variant="ghost" size="icon-sm" title="Monter" aria-label={`Monter « ${topic.title} »`} disabled={first} aria-disabled={pending} onClick={() => run(() => moveTopic(topic.id, "up"))}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button variant="ghost" size="icon-sm" title="Descendre" aria-label={`Descendre « ${topic.title} »`} disabled={last} aria-disabled={pending} onClick={() => run(() => moveTopic(topic.id, "down"))}>
                  <ArrowDown aria-hidden />
                </Button>
              </>
            )}
            <Button variant="ghost" size="icon-sm" title="Supprimer" aria-label={`Supprimer « ${topic.title} »`} onClick={onDelete}>
              <Trash2 aria-hidden />
            </Button>
          </div>
        }
        view={
          topic.notes || topic.lastReport ? (
            <div className={cn("-mt-2 flex flex-wrap gap-x-4 text-[13px] text-muted-foreground", movable && "pl-8")}>
              {topic.notes && <More label="Consignes">{topic.notes}</More>}
              {topic.lastReport && <More label="Rapport">{topic.lastReport}</More>}
            </div>
          ) : null
        }
      >
        <TopicFields draft={draft} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} />
      </InlineEditor>
    </li>
  );
}

/** Long text behind one word, so the list itself stays short; open, it takes the full width. */
function More({ label, children }: { label: string; children: string }) {
  return (
    <details className="open:basis-full">
      <summary className="flex min-h-8 w-fit cursor-pointer items-center rounded-md underline underline-offset-4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-md:min-h-10">{label}</summary>
      <p className="mt-1 mb-2 max-w-prose rounded-lg bg-sunken p-3 break-words whitespace-pre-wrap">{children}</p>
    </details>
  );
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function TopicFields({ draft, onChange }: { draft: Draft; onChange: (patch: Partial<Draft>) => void }) {
  const badTitle = draft.title.trim().length > 0 && draft.title.trim().length < 3;
  const badSlug = draft.slug.trim().length > 0 && !SLUG.test(draft.slug.trim());
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Label text="Titre (français)">
          <Input value={draft.title} onChange={(e) => onChange({ title: e.target.value })} aria-invalid={badTitle} required autoComplete="off" />
        </Label>
        <Label text="Lien de l'article">
          <Input value={draft.slug} onChange={(e) => onChange({ slug: e.target.value })} aria-invalid={badSlug} maxLength={120} autoComplete="off" spellCheck={false} />
          {badSlug && <span role="alert" className="text-[13px] text-destructive">Minuscules, chiffres et tirets seulement.</span>}
        </Label>
      </div>
      <Label text="Consignes (facultatif)">
        <Textarea value={draft.notes} onChange={(e) => onChange({ notes: e.target.value })} rows={3} maxLength={2000} placeholder="Angle, requête visée, voyages à mettre en avant…" />
      </Label>
    </>
  );
}

/** Closing keeps what was typed: opening again finds it. */
function AddTopic({ formRef, onClose }: { formRef: React.RefObject<HTMLFormElement | null>; onClose: () => void }) {
  const [draft, setDraft] = useState(EMPTY);
  const [slugEdited, setSlugEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    startTransition(async () => {
      try {
        const res = await createTopic({ ...draft, slug: draft.slug.trim() || slugify(draft.title) });
        if (res.error) return setError(res.error);
      } catch (err) {
        unstable_rethrow(err);
        return setError("L'ajout n'a pas abouti. Votre texte est toujours là.");
      }
      setDraft(EMPTY);
      setSlugEdited(false);
      setError(null);
      toast.success("Sujet ajouté à la fin du planning");
      onClose();
    });
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="space-y-3 rounded-xl border border-line bg-card p-4"
      aria-label="Ajouter un sujet"
    >
      <TopicFields
        draft={draft}
        onChange={(patch) => {
          if (patch.slug !== undefined) setSlugEdited(patch.slug !== "");
          // The link follows the title until someone writes their own.
          setDraft((d) => ({ ...d, ...patch, ...(patch.title !== undefined && !slugEdited ? { slug: slugify(patch.title) } : {}) }));
        }}
      />
      {error && <p role="alert" className="rounded-lg bg-[var(--color-status-danger-soft)] px-3 py-2 text-sm text-[var(--color-status-danger-text)]">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Ajout…" : "Ajouter au planning"}</Button>
        <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>Annuler</Button>
      </div>
    </form>
  );
}
