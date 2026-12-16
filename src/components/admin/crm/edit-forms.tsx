"use client";

import { startTransition, useActionState, useState } from "react";
import { Pencil } from "lucide-react";
import type { ContactDetail, TravelRequest } from "@/lib/crm-types";
import { updateContact, updateRequest, type FormState } from "@/app/admin/(crm)/crm/actions";
import { Button } from "@/components/admin/ui/button";
import { CIVILITIES, Field, LANGUAGES, NotesField, SelectField } from "./fields";

/**
 * An "edit" button that unfolds its form in place. Submitting goes through onSubmit (not the form
 * `action` prop) so a server error never wipes what was typed.
 */
function EditInPlace({ label, action, children }: {
  label: string;
  action: (state: FormState, data: FormData) => Promise<FormState>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState<FormState, FormData>(async (prev, data) => {
    const next = await action(prev, data);
    if (next.ok) setOpen(false);
    return next;
  }, {});

  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Pencil className="size-3.5" aria-hidden />
        {label}
      </Button>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => submit(data));
      }}
      className="w-full space-y-3 rounded-lg bg-sunken p-3"
    >
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {children}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
      </div>
    </form>
  );
}

export function EditContact({ c }: { c: ContactDetail }) {
  return (
    <EditInPlace label="Modifier" action={updateContact.bind(null, c.id)}>
      <div className="grid gap-3">
        <SelectField label="Civilité" name="civility" options={CIVILITIES} defaultValue={c.civility ?? ""} />
        <Field label="Prénom" name="first_name" defaultValue={c.first_name ?? ""} />
        <Field label="Nom" name="last_name" defaultValue={c.last_name} required />
        <Field label="Email" name="email" type="email" defaultValue={c.email ?? ""} />
        <Field label="Téléphone" name="phone" type="tel" defaultValue={c.phone ?? ""} />
        <Field label="WhatsApp" name="whatsapp" type="tel" defaultValue={c.whatsapp ?? ""} />
        <Field label="Pays" name="country" defaultValue={c.country ?? ""} />
        <Field label="Nationalité" name="nationality" defaultValue={c.nationality ?? ""} />
        <SelectField label="Langue" name="language" options={LANGUAGES} defaultValue={c.language} />
      </div>
    </EditInPlace>
  );
}

export function EditRequest({ contactId, r }: { contactId: number; r: TravelRequest }) {
  return (
    <EditInPlace label="Modifier la demande" action={updateRequest.bind(null, contactId, r.id)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Destination" name="destination" defaultValue={r.destination ?? ""} />
        <Field label="Voyageurs" name="travelers_count" type="number" min={1} max={200} defaultValue={r.travelers_count ?? ""} />
        <Field label="Budget (€)" name="budget" inputMode="decimal" defaultValue={r.budget_cents ? r.budget_cents / 100 : ""} />
        <Field label="Départ souhaité" name="desired_start" type="date" defaultValue={r.desired_start ?? ""} />
        <Field label="Retour souhaité" name="desired_end" type="date" defaultValue={r.desired_end ?? ""} />
        <NotesField defaultValue={r.notes ?? ""} className="sm:col-span-2" />
      </div>
    </EditInPlace>
  );
}
