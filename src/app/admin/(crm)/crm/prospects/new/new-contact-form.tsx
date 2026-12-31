"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { createContact, type FormState } from "../../actions";
import { SOURCES } from "@/lib/crm-types";
import { PREFILL, takePrefill } from "@/lib/search";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Panel } from "@/components/admin/ds/panel";
import { DestinationInput } from "@/components/admin/crm/destination-input";
import { Label } from "@/components/admin/crm/inline-editor";
import { guess } from "@/components/admin/crm/quote/new-quote";
import { CIVILITIES, Field, LANGUAGES, NotesField, Pills, SelectField } from "@/components/admin/crm/fields";

const FOLLOW_UP = [
  { value: "1", label: "Demain" },
  { value: "3", label: "Dans 3 jours" },
  { value: "7", label: "Dans 1 semaine" },
];

export function NewContactForm({ isAdmin }: { isAdmin: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createContact, {});
  const [sameWhatsapp, setSameWhatsapp] = useState(true);
  const [withRequest, setWithRequest] = useState(true);
  const [missingReach, setMissingReach] = useState(false);

  // The save button sits at the bottom of the screen: bring the server's answer into view.
  const errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!state.error) return;
    errorBox.current?.scrollIntoView({ block: "center" });
    errorBox.current?.focus({ preventScroll: true });
  }, [state]);

  // From the search that found nobody: what was typed there is already in its field.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const fill = () => {
      const typed = takePrefill();
      const f = form.current;
      if (!typed || !f) return;
      const field = (name: string) => f.elements.namedItem(name) as HTMLInputElement;
      const known = guess(typed);
      for (const name of ["first_name", "last_name", "email", "phone"] as const) if (known[name]) field(name).value = known[name];
      field(known.last_name ? "phone" : "first_name").focus();
    };
    fill();
    window.addEventListener(PREFILL, fill);
    return () => window.removeEventListener(PREFILL, fill);
  }, []);

  // Submitted by hand rather than through `action=`, which would empty every field after a
  // server error (duplicate, invalid email…) and make the person type everything again.
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (!String(data.get("email")).trim() && !String(data.get("phone")).trim()) {
      setMissingReach(true);
      e.currentTarget.querySelector<HTMLInputElement>('[name="email"]')?.focus();
      return;
    }
    setMissingReach(false);
    startTransition(() => action(data));
  }

  return (
    <form ref={form} onSubmit={onSubmit} className="max-w-3xl space-y-4">
      {state.error && (
        <div ref={errorBox} tabIndex={-1} role="alert" className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {state.error}
          {state.duplicate && state.duplicateId && (
            <> <Link className="font-medium underline" href={`/admin/crm/prospects/${state.duplicateId}`}>Ouvrir la fiche existante</Link></>
          )}
          {state.duplicate && !isAdmin && " Un administrateur arbitrera ce doublon."}
          {state.duplicate && isAdmin && (
            <label className="mt-2 flex items-center gap-2 text-foreground">
              <input type="checkbox" name="force" value="1" className="size-4 accent-foreground" /> Créer quand même (doublon arbitré)
            </label>
          )}
        </div>
      )}

      <Panel title="Qui">
        <div className="grid gap-4 sm:grid-cols-[6rem_1fr_1fr]">
          <SelectField label="Civilité" name="civility" options={CIVILITIES} />
          <Field label="Prénom" name="first_name" autoComplete="off" autoFocus />
          <Field label="Nom" name="last_name" autoComplete="off" required />
        </div>
      </Panel>

      <Panel title="Comment le joindre">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" name="email" type="email" autoComplete="off" aria-invalid={missingReach || undefined} />
          <Field label="Téléphone" name="phone" type="tel" autoComplete="off" aria-invalid={missingReach || undefined} hint="Avec l'indicatif, par ex. +33" />
        </div>
        <p role={missingReach ? "alert" : undefined} className={missingReach ? "mt-2 text-sm text-destructive" : "mt-2 text-xs text-muted-foreground"}>
          Un email ou un téléphone est obligatoire.
        </p>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" name="same_whatsapp" value="1" checked={sameWhatsapp} onChange={(e) => setSameWhatsapp(e.target.checked)} className="size-4 accent-foreground" />
          Ce téléphone est aussi son WhatsApp
        </label>
        {!sameWhatsapp && <Field label="WhatsApp" name="whatsapp" type="tel" className="mt-3 sm:max-w-xs" />}

        <div className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <Field label="Pays" name="country" />
          <Field label="Nationalité" name="nationality" />
          <SelectField label="Langue" name="language" options={LANGUAGES} defaultValue="fr" />
          {isAdmin && <SelectField label="Arrivé par" name="source" options={SOURCES} defaultValue="telephone" />}
        </div>
      </Panel>

      <Panel title="Sa demande de voyage">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="with_request" value="1" checked={withRequest} onChange={(e) => setWithRequest(e.target.checked)} className="size-4 accent-foreground" />
          Créer une demande maintenant
        </label>
        {withRequest && (
          <div className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Label text="Destination souhaitée" className="sm:col-span-2"><DestinationInput name="destination" placeholder="Choisir ou écrire" /></Label>
              <Field label="Voyageurs" name="travelers_count" type="number" min={1} max={200} />
              <Field label="Budget (€)" name="budget" inputMode="decimal" />
              <Field label="Départ souhaité" name="desired_start" type="date" />
              <Field label="Retour souhaité" name="desired_end" type="date" />
              <NotesField className="sm:col-span-2" />
            </div>
            <Pills legend="Le relancer" name="follow_up" options={FOLLOW_UP} defaultValue="1" />
          </div>
        )}
      </Panel>

      {/* Stays in reach at the bottom of the screen however far the form is scrolled. */}
      <div className="sticky bottom-0 z-10 flex items-center justify-end gap-2 border-t border-line bg-background/95 py-3 backdrop-blur">
        <Link href="/admin/crm/prospects" className={buttonVariants({ variant: "ghost" })}>Annuler</Link>
        <Button type="submit" variant="accent" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer le prospect"}</Button>
      </div>
    </form>
  );
}
