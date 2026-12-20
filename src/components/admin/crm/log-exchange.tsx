"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { toast } from "sonner";
import { logExchange, type FormState } from "@/app/admin/(crm)/crm/actions";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { Chip } from "@/components/admin/ds/chip";
import { Pills } from "./fields";

const OUTCOMES = [
  { value: "abouti", label: "Appel abouti" },
  { value: "sans_reponse", label: "Pas de réponse" },
  { value: "message", label: "Message envoyé" },
  { value: "note", label: "Note" },
];

const WHEN = [
  { value: "none", label: "Ne pas changer" },
  { value: "1", label: "Demain" },
  { value: "3", label: "+3 jours" },
  { value: "7", label: "+1 semaine" },
  { value: "30", label: "+1 mois" },
  { value: "date", label: "Autre date" },
];

/** What happened with this person, and when to come back: one box, one button. */
export function LogExchange({ contactId, request }: {
  contactId: number;
  request: { id: number; destination: string | null; follow: { text: string; tone: "problem" | "warn" | "neutral" } | null } | null;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [other, setOther] = useState(false);
  const urgent = request !== null && request.follow?.tone !== "neutral";
  const [state, submit, pending] = useActionState<FormState, FormData>(async (prev, data) => {
    const next = await logExchange(contactId, request?.id ?? null, prev, data);
    if (next.ok) {
      form.current?.reset();
      setOther(false);
      toast.success("Enregistré");
    }
    return next;
  }, {});

  return (
    <form
      ref={form}
      // Submitted by hand so that a server error never wipes what was typed.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => submit(data));
      }}
      onChange={(e) => {
        const t = e.target as unknown as HTMLInputElement;
        if (t.name === "follow_up") setOther(t.value === "date");
      }}
      className="space-y-3 rounded-xl border border-line bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="eyebrow !text-foreground">Que s&apos;est-il passé ?</h2>
        {request && <Chip tone={request.follow?.tone ?? "problem"}>{request.follow ? `Relance : ${request.follow.text}` : "Relance non planifiée"}</Chip>}
      </div>
      <Pills legend="Résultat" name="outcome" options={OUTCOMES} />
      <Textarea name="body" rows={3} maxLength={2000} aria-label="Ce qui a été dit" placeholder="Ce que le client a dit…" />
      {request && (
        <>
          <Pills legend={`Relancer${request.destination ? ` (${request.destination})` : ""}`} name="follow_up" options={WHEN} defaultValue={urgent ? "3" : "none"} />
          {other && <Input name="follow_up_date" type="datetime-local" required aria-label="Date de la prochaine relance" className="w-56" />}
        </>
      )}
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <div className="flex justify-end">
        <Button type="submit" variant="accent" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</Button>
      </div>
    </form>
  );
}
