"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { toast } from "sonner";
import type { PartnerDetail, PartnerRole } from "@/lib/crm-types";
import { PARTNER_ROLES } from "@/lib/partner";
import { savePartner, type Saved } from "@/app/admin/(crm)/crm/agences/actions";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { FormDialog, type DialogProps } from "../record/form-dialog";
import { Row } from "../trip/dialogs";
import { CountryInput } from "./country-input";

const EMAIL = /^\S+@\S+\.\S+$/;
type Texts = Record<"name" | "country" | "conditions" | "notes" | "person" | "phone" | "email", string>;

/** `at`: the field to start in. A new agency also takes its first contact. */
export function PartnerDialog({ p, name = "", at = "name", onSaved, ...props }: DialogProps & { p?: PartnerDetail; name?: string; at?: "name" | "conditions"; onSaved: (res: Saved) => void }) {
  const id = useId();
  const [first] = useState<Texts>(() => ({ name: p?.name ?? name, country: p?.country ?? "", conditions: p?.conditions ?? "", notes: p?.notes ?? "", person: "", phone: "", email: "" }));
  const [v, setV] = useState(first);
  const [roles, setRoles] = useState<PartnerRole[]>(p?.roles ?? []);
  const [checked, setChecked] = useState(false);
  const [same, setSame] = useState<number | null>(null);
  const email = v.email.trim();
  const wrong = { name: !v.name.trim(), roles: roles.length === 0, email: !!email && !EMAIL.test(email) };
  const set = (k: keyof Texts) => (e: { target: { value: string } }) => { setV((x) => ({ ...x, [k]: e.target.value })); if (k === "name") setSame(null); };
  const or = (s: string) => s.trim() || null;

  return (
    <FormDialog
      {...props}
      title={p ? "Modifier l'agence" : "Ajouter une agence"}
      submit={p ? "Enregistrer" : "Ajouter"}
      dirty={(Object.keys(first) as (keyof Texts)[]).some((k) => v[k].trim() !== first[k]) || roles.length !== (p?.roles.length ?? 0) || roles.some((r) => !p?.roles.includes(r))}
      check={() => { setChecked(true); return !Object.values(wrong).some(Boolean); }}
      save={async () => {
        const person = or(v.person) ?? (or(v.phone) || email ? v.name.trim() : null);
        const res = await savePartner(p?.id ?? null, {
          name: v.name.trim(), country: or(v.country), roles, conditions: or(v.conditions),
          ...(p ? { notes: or(v.notes) } : person ? { contact: { name: person, phone: or(v.phone), email: email || null } } : {}),
        });
        setSame(res.duplicateId ?? null);
        return res;
      }}
      onSaved={(res) => { toast.success(p ? "Enregistré." : `${v.name.trim()} est ajoutée.`); onSaved(res); }}
    >
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Row label="Nom de l'agence" error={checked && wrong.name ? "Écrivez le nom de l'agence." : undefined}>
          {(a) => <Input {...a} aria-invalid={a["aria-invalid"] || same !== null} value={v.name} onChange={set("name")} maxLength={255} autoComplete="off" autoFocus={at === "name"} required />}
        </Row>
        <Row label="Pays">{() => <CountryInput value={v.country} onChange={set("country")} />}</Row>
      </div>
      {same !== null && <p className="-mt-1 text-sm">Cette agence existe déjà. <Link href={`/admin/crm/agences/${same}`} className="inline-flex items-center underline underline-offset-4 max-lg:min-h-11">Ouvrir sa fiche</Link></p>}
      <fieldset aria-describedby={checked && wrong.roles ? `${id}-role` : undefined}>
        <legend className="mb-1 text-[13px] font-medium">Que fait cette agence ?</legend>
        {PARTNER_ROLES.map((r) => (
          <label key={r.value} className="flex cursor-pointer items-start gap-3 py-1.5">
            <Checkbox checked={roles.includes(r.value)} onCheckedChange={(on) => setRoles((x) => (on === true ? [...x, r.value] : x.filter((y) => y !== r.value)))} aria-invalid={checked && wrong.roles} className="mt-0.5" />
            <span className="text-sm font-medium">{r.label}<span className="block text-[13px] font-normal text-muted-foreground">{r.hint}</span></span>
          </label>
        ))}
        {checked && wrong.roles && <p id={`${id}-role`} role="alert" className="mt-1 text-[13px] text-destructive">Cochez au moins un rôle.</p>}
      </fieldset>
      {!p && (
        <>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Row label="Personne à joindre">{() => <Input value={v.person} onChange={set("person")} maxLength={255} autoComplete="off" />}</Row>
            <Row label="Téléphone ou WhatsApp">{() => <Input type="tel" value={v.phone} onChange={set("phone")} maxLength={40} autoComplete="off" />}</Row>
          </div>
          <Row label="Email" error={checked && wrong.email ? "Cette adresse semble incomplète." : undefined}>{(a) => <Input {...a} type="email" value={v.email} onChange={set("email")} maxLength={254} autoComplete="off" />}</Row>
        </>
      )}
      <Row label="Conditions">{() => <Textarea value={v.conditions} onChange={set("conditions")} maxLength={5000} autoFocus={at === "conditions"} placeholder="Commission ou tarifs nets, délai de paiement, annulation…" />}</Row>
      {p && <Row label="Notes">{() => <Textarea value={v.notes} onChange={set("notes")} maxLength={5000} />}</Row>}
    </FormDialog>
  );
}
