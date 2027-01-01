"use client";

import { startTransition, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import type { FormState } from "@/app/admin/(crm)/crm/actions";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { Problem } from "../quote/quote-parts";

export type DialogProps = { open: boolean; onClose: () => void; finalFocus: () => HTMLElement | true };

/**
 * A form in a window: Escape, the cross and "Annuler" ask before losing what was typed, Ctrl+Enter saves,
 * the first wrong field gets the focus, and an error keeps everything in place.
 */
export function FormDialog<R extends FormState = FormState>({ open, onClose, finalFocus, title, submit, busy = "Enregistrement…", danger, dirty, check, save, onSaved, aside, wide, children }: DialogProps & {
  title: string;
  submit: string;
  /** What the button says while it works. */
  busy?: string;
  /** The button is red. */
  danger?: boolean;
  /** Something would be lost by closing. */
  dirty: boolean;
  /** Shows what is wrong; true when it can be sent. */
  check?: () => boolean;
  save: () => Promise<R>;
  /** Gets what `save` answered: state set during the save would still be the old one here. */
  onSaved: (res: R) => void;
  /** A button at the other end of the foot: "Supprimer". */
  aside?: React.ReactNode;
  /** Room for something to look at. */
  wide?: boolean;
  children: React.ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  function ask() {
    if (pending) return;
    // A second Escape goes back to the form: it must never throw the changes away.
    if (leaving) setLeaving(false);
    else if (dirty) setLeaving(true);
    else onClose();
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (pending || leaving) return;
    if (check && !check()) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-invalid]")?.focus());
      return;
    }
    setError(null);
    start(async () => {
      try {
        const res = await save();
        // In a transition, the window closes at the moment the page behind it is up to date.
        if (res.ok) startTransition(() => onSaved(res));
        // An empty error: it is already written under its own field.
        else if (res.error === "") requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
        else setError(res.error ?? "L'enregistrement n'a pas abouti. Rien n'est perdu, réessayez.");
      } catch (err) {
        unstable_rethrow(err); // a redirect to the login page is not a failure
        setError("Le CRM n'a pas répondu. Rien n'est perdu, réessayez.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && ask()}>
      <DialogContent finalFocus={finalFocus} className={cn(phoneSheet, TOUCH, "max-h-[calc(100dvh-1rem)] overflow-y-auto", wide ? "sm:max-w-2xl" : "sm:max-w-lg")}>
        <form
          ref={form}
          noValidate
          onSubmit={send}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
            e.preventDefault();
            e.currentTarget.requestSubmit();
          }}
          className="grid gap-4"
        >
          <DialogTitle className="pr-10">{title}</DialogTitle>
          {children}
          <Problem>{error}</Problem>
          <DialogFooter className="sticky -bottom-5 z-10 bg-card max-sm:flex-row max-sm:[&>button]:flex-1">
            {leaving ? (
              <>
                <p role="alert" className="font-medium max-sm:hidden sm:mr-auto sm:self-center">Abandonner les modifications ?</p>
                <Button type="button" variant="outline" onClick={onClose}>Abandonner</Button>
                {/* The keys keep this button from turning into the submit one under the very click that pressed it. */}
                <Button key="stay" type="button" autoFocus onClick={() => setLeaving(false)}>Continuer</Button>
              </>
            ) : (
              <>
                {aside}
                <Button type="button" variant="outline" disabled={pending} onClick={ask}>Annuler</Button>
                <Button key="send" type="submit" variant={danger ? "accent" : "default"} disabled={pending}>{pending ? busy : submit}</Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const PILL = "inline-flex h-9 items-center rounded-full border border-line-strong px-3.5 text-[13px] transition-colors peer-checked:border-foreground peer-checked:bg-foreground peer-checked:text-background peer-focus-visible:ring-2 peer-focus-visible:ring-brand-accent peer-focus-visible:ring-offset-2 hover:border-foreground max-lg:h-11 max-lg:text-sm";

/** Several choices at once, as the same pills. */
export function Choices({ legend, options, value, onChange }: { legend: string; options: readonly string[]; value: string[]; onChange: (value: string[]) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-[13px] font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <label key={o} className="max-w-full cursor-pointer">
            <input type="checkbox" checked={value.includes(o)} onChange={(e) => onChange(e.target.checked ? [...value, o] : value.filter((x) => x !== o))} className="peer sr-only" />
            <span className={PILL}>{o}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One choice among a few, as pills. */
export function Choice<T extends string>({ legend, name, options, value, onChange, invalid, hint }: {
  legend: string; name: string; options: readonly { value: T; label: string }[]; value: T | ""; onChange: (value: T) => void; invalid?: string; hint?: string;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <label key={o.value} className="cursor-pointer">
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} data-invalid={invalid ? "" : undefined} className="peer sr-only" />
            <span className={PILL}>{o.label}</span>
          </label>
        ))}
      </div>
      {invalid && <p role="alert" className="mt-1.5 text-[13px] text-destructive">{invalid}</p>}
      {hint && <p role="status" className="mt-1.5 text-[13px] text-muted-foreground">{hint}</p>}
    </fieldset>
  );
}
