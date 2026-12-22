"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Check, Pencil, X } from "lucide-react";
import type { FormState } from "@/app/admin/(crm)/crm/actions";
import { Button } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";
import { Fold } from "./fold";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Label({ text, children, className }: { text: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="text-[13px] font-medium">{text}</span>
      {children}
    </label>
  );
}

/**
 * A card that shows `view` and, on the pencil, folds it into its form in the same place: no duplicated
 * values, focus goes to the first field, Escape cancels (asking first when something changed), Ctrl+Enter
 * saves, and the blocks that changed (marked with data-fact in the view) flash once after saving.
 *
 * The parent owns the values. `onOpen` resets them; `save` sends them.
 */
export function InlineEditor({ editLabel, savedLabel, head, chip, view, version, dirty, changed, onOpen, save, stacked, children }: {
  /** Names the pencil and the form: "Modifier la demande". */
  editLabel: string;
  savedLabel: string;
  head: React.ReactNode;
  chip?: React.ReactNode;
  view: React.ReactNode;
  /** The saved record: when it changes, the new page data has arrived. */
  version: unknown;
  dirty: boolean;
  /** The data-fact blocks touched by the current changes. */
  changed: string[];
  onOpen: () => void;
  save: () => Promise<FormState>;
  /** On a phone, put the buttons under the title: for rows with several of them. */
  stacked?: boolean;
  children: React.ReactNode;
}) {
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const toFlash = useRef<string[]>([]);
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const focusFirst = (options?: FocusOptions) => form.current?.querySelector<HTMLElement>("input, select, textarea")?.focus(options);

  useEffect(() => () => clearTimeout(savedTimer.current), []);

  // After a save the page data is new: flash the blocks that changed so the person sees what moved.
  useEffect(() => {
    if (!toFlash.current.length) return;
    const facts = toFlash.current;
    toFlash.current = [];
    if (reducedMotion()) return;
    facts.forEach((k) => {
      root.current?.querySelectorAll<HTMLElement>(`[data-fact="${k}"]`).forEach((el) => {
        el.animate(
          [{ backgroundColor: "color-mix(in srgb, var(--color-money) 28%, transparent)" }, {}],
          { duration: 1400, easing: "ease-out" },
        );
      });
    });
  }, [version]);

  function open() {
    onOpen();
    setError(null);
    setConfirming(false);
    setSaved(false);
    setEditing(true);
    // Let the fold start opening, then bring the card fully into view and start typing in the first field.
    requestAnimationFrame(() => focusFirst({ preventScroll: true }));
    // Scroll once the fold has finished growing. The form's own height is final even if the animation runs late.
    setTimeout(() => {
      const el = root.current;
      if (!el) return;
      // A form taller than the screen starts at its top (title and first field visible); a shorter one just comes fully into view.
      const fits = (form.current?.offsetHeight ?? 0) + 80 < window.innerHeight - 120;
      el.scrollIntoView({ block: fits ? "nearest" : "start", behavior: reducedMotion() ? "auto" : "smooth" });
    }, reducedMotion() ? 0 : 220);
  }

  function close() {
    setEditing(false);
    setConfirming(false);
    setError(null);
    toggle.current?.focus({ preventScroll: true });
  }

  /** Leaving with unsaved changes asks first, in the form itself. */
  function requestClose() {
    if (pending) return;
    if (dirty) setConfirming(true);
    else close();
  }

  function keepEditing() {
    setConfirming(false);
    focusFirst();
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const invalid = e.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (invalid) return invalid.focus();
    if (!dirty) return close();
    startTransition(async () => {
      let res: FormState;
      try {
        res = await save();
      } catch (err) {
        unstable_rethrow(err); // a redirect to the login page is not a failure
        res = {};
      }
      if (!res.ok) {
        setError(res.error ?? "L'enregistrement n'a pas abouti. Vos modifications sont toujours là.");
        return;
      }
      toFlash.current = changed;
      close();
      setSaved(true);
      clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setSaved(false), 3000);
    });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLFormElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      // A second Escape goes back to the form: it must never throw the changes away.
      if (confirming) keepEditing();
      else requestClose();
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.currentTarget.requestSubmit();
    }
  }

  return (
    <div ref={root} className="@container scroll-mt-20 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className={cn("min-w-0 flex-1", stacked && "max-sm:basis-full")}>{head}</div>
        {chip}
        {saved && (
          <span role="status" className="inline-flex h-8 items-center gap-1 text-[13px] font-medium">
            <Check className="size-4 text-money" aria-hidden />
            {savedLabel}
          </span>
        )}
        <Button
          ref={toggle}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-expanded={editing}
          aria-controls={panelId}
          aria-label={editing ? "Fermer la modification" : editLabel}
          title={editing ? "Fermer (Échap)" : editLabel}
          onClick={editing ? requestClose : open}
        >
          {editing ? <X className="size-4" aria-hidden /> : <Pencil className="size-4" aria-hidden />}
        </Button>
      </div>

      <div>
        <Fold open={!editing}>{view}</Fold>
        <Fold open={editing} id={panelId}>
          <form ref={form} onSubmit={submit} onKeyDown={onKeyDown} noValidate className="space-y-4" aria-label={editLabel}>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-sunken px-3 py-2 text-[13px]">
              <span className="flex items-center gap-2 font-medium">
                <span aria-hidden className="size-2 rounded-full bg-brand-accent" />
                Modification en cours
              </span>
              {dirty && <span role="status" className="text-muted-foreground">Non enregistré</span>}
            </div>

            {children}

            {confirming ? (
              <div role="alert" className="sticky bottom-2 z-10 flex flex-wrap items-center gap-2 rounded-lg bg-sunken px-3 py-2.5 sm:static">
                <p className="mr-auto text-sm font-medium">Abandonner les modifications ?</p>
                <Button type="button" size="sm" variant="outline" onClick={close}>Abandonner</Button>
                <Button type="button" size="sm" autoFocus onClick={keepEditing}>Continuer à modifier</Button>
              </div>
            ) : (
              <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 bg-card max-sm:border-t max-sm:border-line max-sm:py-3 sm:static">
                {error && <p role="alert" className="basis-full rounded-lg bg-[var(--color-status-danger-soft)] px-3 py-2 text-sm text-[var(--color-status-danger-text)]">{error}</p>}
                <Button type="submit" size="sm" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</Button>
                <Button type="button" size="sm" variant="ghost" onClick={requestClose} disabled={pending}>Annuler</Button>
                <p className="ml-auto hidden text-xs text-muted-foreground @xl:block">Échap pour annuler · Ctrl+Entrée pour enregistrer</p>
              </div>
            )}
          </form>
        </Fold>
      </div>
    </div>
  );
}
