"use client";

import { useActionState } from "react";
import { createContact, type FormState } from "../../actions";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import { Card } from "@/components/admin/ui/card";

function Field({ label, name, type = "text", required = false }: { label: string; name: string; type?: string; required?: boolean }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}{required && " *"}</Label>
      <Input id={name} name={name} type={type} required={required} />
    </div>
  );
}

export function NewContactForm({ isAdmin }: { isAdmin: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createContact, {});

  return (
    <Card className="max-w-2xl p-6">
      <form action={action} className="space-y-4">
        {state.error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {state.error}
            {state.duplicate && state.duplicateId && (
              <> <a className="underline" href={`/admin/crm/prospects/${state.duplicateId}`}>Ouvrir la fiche existante</a></>
            )}
            {state.duplicate && !isAdmin && " Un administrateur arbitrera ce doublon."}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prénom" name="first_name" />
          <Field label="Nom" name="last_name" required />
          <Field label="Email" name="email" type="email" />
          <Field label="Téléphone" name="phone" type="tel" />
          <Field label="Pays" name="country" />
          <div className="space-y-1.5">
            <Label htmlFor="language">Langue</Label>
            <select id="language" name="language" defaultValue="fr" className="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm">
              <option value="fr">Français</option>
              <option value="en">English</option>
              <option value="es">Español</option>
            </select>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Un email ou un téléphone est obligatoire.</p>

        <fieldset className="space-y-3 rounded-lg border p-4">
          <legend className="px-1 text-sm font-medium">Demande de voyage</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="with_request" value="1" defaultChecked /> Créer une demande (prospect actif, relance demain à 9 h)
          </label>
          <Field label="Destination souhaitée" name="destination" />
        </fieldset>

        {isAdmin && state.duplicate && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="force" value="1" /> Créer quand même (doublon arbitré)
          </label>
        )}
        <Button type="submit" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</Button>
      </form>
    </Card>
  );
}
