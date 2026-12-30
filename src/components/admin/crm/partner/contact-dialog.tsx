"use client";

import { useState } from "react";
import type { PartnerContact } from "@/lib/crm-types";
import { saveContact, type Saved } from "@/app/admin/(crm)/crm/agences/actions";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { Input } from "@/components/admin/ui/input";
import { FormDialog, type DialogProps } from "../record/form-dialog";
import { Row } from "../trip/dialogs";

const EMAIL = /^\S+@\S+\.\S+$/;

export function ContactDialog({ partnerId, c, onSaved, ...props }: DialogProps & { partnerId: number; c?: PartnerContact; onSaved: (res: Saved) => void }) {
  const [first] = useState(() => ({ name: c?.name ?? "", job: c?.job ?? "", phone: c?.phone ?? "", email: c?.email ?? "" }));
  const [v, setV] = useState(first);
  const [urgent, setUrgent] = useState(c?.urgent ?? false);
  const [checked, setChecked] = useState(false);
  const [phone, email] = [v.phone.trim(), v.email.trim()];
  const errors = {
    name: v.name.trim() ? undefined : "Écrivez un nom.",
    phone: phone ? undefined : urgent ? "Un numéro d'urgence doit avoir un téléphone." : email ? undefined : "Ajoutez un téléphone ou un email.",
    email: !email || EMAIL.test(email) ? undefined : "Cette adresse semble incomplète.",
  };
  const shown: Partial<typeof errors> = checked ? errors : {};
  const set = (k: keyof typeof first) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));

  return (
    <FormDialog
      {...props}
      title={c ? "Modifier le contact" : "Ajouter un contact"}
      submit={c ? "Enregistrer" : "Ajouter"}
      dirty={(Object.keys(first) as (keyof typeof first)[]).some((k) => v[k].trim() !== first[k]) || urgent !== (c?.urgent ?? false)}
      check={() => { setChecked(true); return !Object.values(errors).some(Boolean); }}
      save={() => saveContact(partnerId, c?.id ?? null, { name: v.name.trim(), job: v.job.trim() || null, phone: phone || null, email: email || null, urgent })}
      onSaved={onSaved}
    >
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Row label="Nom" error={shown.name}>{(a) => <Input {...a} value={v.name} onChange={set("name")} maxLength={255} autoComplete="off" autoFocus required />}</Row>
        <Row label="Fonction">{() => <Input value={v.job} onChange={set("job")} maxLength={120} autoComplete="off" placeholder="Réservations, comptabilité…" />}</Row>
        <Row label="Téléphone ou WhatsApp" error={shown.phone}>{(a) => <Input {...a} type="tel" value={v.phone} onChange={set("phone")} maxLength={40} autoComplete="off" placeholder="+212…" />}</Row>
        <Row label="Email" error={shown.email}>{(a) => <Input {...a} type="email" value={v.email} onChange={set("email")} maxLength={254} autoComplete="off" />}</Row>
      </div>
      <label className="flex cursor-pointer items-start gap-3 py-1">
        <Checkbox checked={urgent} onCheckedChange={(on) => setUrgent(on === true)} className="mt-0.5" />
        <span className="text-sm font-medium">Numéro d&apos;urgence pendant les voyages<span className="block text-[13px] font-normal text-muted-foreground">Il s&apos;affiche dans les dossiers que cette agence organise.</span></span>
      </label>
    </FormDialog>
  );
}
