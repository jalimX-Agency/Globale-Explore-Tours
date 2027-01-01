"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = ["Fichier", "Colonnes", "Vérification"];

/** Where the import is; a step already done opens again. On a phone, only the current one is named. */
export function Steps({ step, onGo }: { step: number; onGo?: (step: number) => void }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground max-sm:gap-x-3">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < step;
        const disc = (
          <span className={cn("grid size-6 place-items-center rounded-full border text-[13px] font-semibold", done ? "border-transparent bg-[var(--color-status-success-soft)] text-[var(--color-status-success-text)]" : n === step ? "border-foreground bg-foreground text-background" : "border-line-strong")}>
            {done ? <Check className="size-3.5" aria-hidden /> : n}
          </span>
        );
        const name = <span className={cn(n !== step && "max-sm:sr-only")}>{label}</span>;
        return (
          <li key={label} aria-current={n === step ? "step" : undefined} className={cn("flex items-center", n === step && "font-semibold text-foreground")}>
            {done && onGo ? (
              <button type="button" onClick={() => onGo(n)} aria-label={`Revenir à l'étape ${label}`} className="flex items-center gap-2 rounded-md underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:outline-none max-lg:min-h-11 max-lg:min-w-11 max-sm:justify-center">{disc}{name}</button>
            ) : <span className="flex items-center gap-2 max-lg:min-h-11">{disc}{name}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** One question, answered by one of a few buttons. */
export function Choice<T extends string>({ name, legend, hint, options, value, onChange }: {
  name: string; legend: string; hint?: string; options: [T, string][]; value: T | null; onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="font-medium">{legend}</legend>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map(([v, label]) => (
          <label key={v} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-line-strong px-3 py-1.5 text-sm has-checked:border-foreground has-checked:bg-sunken has-focus-visible:ring-2 has-focus-visible:ring-brand-accent/40 max-lg:min-h-11 max-sm:w-full">
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="size-4 shrink-0 accent-foreground outline-none" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The way back and the way on, always in reach. `above`: what floats over it, like the selection bar. */
export function Footer({ status, wrong, above, children }: { status?: string; wrong?: boolean; above?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 z-20 -mx-1 space-y-2 px-1">
      {above}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line bg-background py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <p role="status" className={cn("min-w-0 text-sm", wrong ? "font-medium text-destructive" : "text-muted-foreground")}>{status}</p>
        <div className="flex gap-2 max-lg:[&_button]:min-h-11 max-sm:w-full max-sm:[&_button]:flex-1 max-sm:[&_button]:px-2">{children}</div>
      </div>
    </div>
  );
}
