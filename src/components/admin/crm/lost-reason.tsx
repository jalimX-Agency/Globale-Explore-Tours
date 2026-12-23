"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";

const REASONS = ["Prix", "Dates impossibles", "Parti avec un concurrent", "Projet annulé", "Sans réponse"];

/** Closing a request as lost always says why: one tap for the usual reasons, or a few words. */
export function LostReason({ onConfirm, onCancel, cancelLabel = "Annuler", question = "Pourquoi est-elle perdue ?", confirmLabel = "Marquer perdue", pending = false }: {
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  cancelLabel?: string;
  question?: string;
  confirmLabel?: string;
  pending?: boolean;
}) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  // The first choice rather than the text field: on a phone the keyboard would cover the choices.
  useEffect(() => first.current?.focus(), []);

  function pick(value: string) {
    setReason(value);
    setMissing(false);
  }

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason.trim()) return onConfirm(reason.trim());
        setMissing(true);
        e.currentTarget.querySelector("input")?.focus();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }}
    >
      <p id={id} className="text-sm font-medium">{question}</p>
      <div role="group" aria-labelledby={id} className="flex flex-wrap gap-1.5">
        {REASONS.map((r, i) => (
          <button
            key={r}
            ref={i === 0 ? first : undefined}
            type="button"
            aria-pressed={reason === r}
            onClick={() => pick(r)}
            className={cn(
              "h-10 cursor-pointer rounded-full border px-3.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2 lg:h-8",
              reason === r ? "border-foreground bg-foreground text-background" : "border-line-strong hover:border-foreground",
            )}
          >
            {r}
          </button>
        ))}
      </div>
      <Input
        aria-label="Autre motif"
        placeholder="Autre motif"
        maxLength={255}
        value={REASONS.includes(reason) ? "" : reason}
        onChange={(e) => pick(e.target.value)}
        aria-invalid={missing}
        aria-describedby={missing ? `${id}-err` : undefined}
        className="max-lg:h-11 max-lg:text-base"
      />
      {missing && <p id={`${id}-err`} role="alert" className="text-[13px] text-destructive">Choisissez un motif ou écrivez-le.</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" className="max-lg:h-11" disabled={pending}>{pending ? "Enregistrement…" : confirmLabel}</Button>
        <Button type="button" variant="ghost" className="max-lg:h-11" onClick={onCancel}>{cancelLabel}</Button>
      </div>
    </form>
  );
}
