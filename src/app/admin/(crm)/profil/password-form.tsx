"use client";

import { useActionState } from "react";
import { changePassword, type FormState } from "../crm/actions";
import { Button } from "@/components/admin/ui/button";
import { Field } from "@/components/admin/crm/fields";

export function PasswordForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(changePassword, {});

  return (
    <form action={action} className="space-y-3">
      {state.error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>}
      {state.ok && <p role="status" className="rounded-lg bg-sunken px-3 py-2 text-sm">Mot de passe modifié. Vos autres appareils ont été déconnectés.</p>}
      {/* Lets password managers attach the new password to the right account. */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <Field label="Mot de passe actuel" name="current_password" type="password" autoComplete="current-password" required />
      <Field label="Nouveau mot de passe" name="password" type="password" autoComplete="new-password" minLength={12} required hint="12 caractères minimum" />
      <Field label="Confirmer le nouveau mot de passe" name="password_confirmation" type="password" autoComplete="new-password" minLength={12} required />
      <Button type="submit" disabled={pending}>{pending ? "Enregistrement…" : "Changer le mot de passe"}</Button>
    </form>
  );
}
