"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import type { Apporteur } from "@/lib/crm-types";
import { saveApporteur, type Outcome } from "@/app/admin/(crm)/crm/apporteurs/actions";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { Input } from "@/components/admin/ui/input";
import { FormDialog, type DialogProps } from "../record/form-dialog";
import { Row } from "../trip/dialogs";

type Values = { name: string; email: string; phone: string; rate: string };
const EMAIL = /^\S+@\S+\.\S+$/;

/** "7,5" to 750. Null when it is not a rate from 0 to 50 %. */
export function points(text: string): number | null {
  const raw = text.replace(/[\s%]/g, "").replace(",", ".");
  const n = raw === "" ? NaN : Number(raw);
  return n >= 0 && n <= 50 ? Math.round(n * 100) : null;
}

/** `invite`: opened to give an access, so the box is already ticked. */
export function ApporteurDialog({ a, invite = false, onSaved, ...props }: DialogProps & { a?: Apporteur; invite?: boolean; onSaved: (res: Outcome) => void }) {
  const id = useId();
  const [first] = useState<Values>(() => ({ name: a?.name ?? "", email: a?.email ?? "", phone: a?.phone ?? "", rate: String((a?.commission_rate_bp ?? 1000) / 100).replace(".", ",") }));
  const [v, setV] = useState(first);
  const [access, setAccess] = useState(invite);
  const [checked, setChecked] = useState(false);
  const hasAccount = !!a && a.access !== "none";
  const email = v.email.trim();
  const bp = points(v.rate);
  const errors: Partial<Record<keyof Values, string>> = checked ? {
    name: v.name.trim() ? undefined : "Écrivez son nom.",
    email: email ? (EMAIL.test(email) ? undefined : "Cette adresse semble incomplète.")
      : access ? "Pour donner un accès, il faut son email." : hasAccount ? "Cette personne se connecte avec son email : gardez-en un." : undefined,
    rate: bp === null ? "Le taux va de 0 à 50 %." : undefined,
  } : {};
  const set = (k: keyof Values) => (e: { target: { value: string } }) => setV((p) => ({ ...p, [k]: e.target.value }));

  return (
    <FormDialog
      {...props}
      title={a ? "Modifier l'apporteur" : "Ajouter un apporteur"}
      submit={a ? "Enregistrer" : "Ajouter"}
      dirty={(Object.keys(first) as (keyof Values)[]).some((k) => v[k].trim() !== first[k]) || access !== invite}
      check={() => {
        setChecked(true);
        return !!v.name.trim() && bp !== null && (email ? EMAIL.test(email) : !access && !hasAccount);
      }}
      save={() => saveApporteur(a?.id ?? null, { name: v.name.trim(), email: email || null, phone: v.phone.trim() || null, commission_rate_bp: bp!, access })}
      onSaved={(saved) => {
        if (saved.mailed === false) toast.error("Enregistré, mais l'email n'est pas parti. Renvoyez l'accès depuis sa page.");
        else toast.success(saved.mailed ? `Enregistré. Un lien est parti à ${email}.` : a ? "Enregistré." : `${v.name.trim()} est dans la liste.`);
        onSaved(saved);
      }}
    >
      <Row label="Nom" error={errors.name}>{(p) => <Input {...p} value={v.name} onChange={set("name")} maxLength={255} autoComplete="off" autoFocus={!invite} required />}</Row>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Row label="Email" error={errors.email}>{(p) => <Input {...p} type="email" value={v.email} onChange={set("email")} maxLength={254} autoComplete="off" autoFocus={invite} />}</Row>
        <Row label="Téléphone">{() => <Input type="tel" value={v.phone} onChange={set("phone")} maxLength={40} autoComplete="off" />}</Row>
      </div>
      {hasAccount && email !== first.email && <p role="status" className="-mt-1 text-[13px] text-muted-foreground">Cette adresse devient aussi celle de sa connexion.</p>}
      <Row label="Commission, en % du prix de vente" error={errors.rate}>
        {(p) => (
          <span className="relative w-32">
            <Input {...p} inputMode="decimal" value={v.rate} onChange={set("rate")} maxLength={5} autoComplete="off" className="pr-8 tabular-nums" />
            <span aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
          </span>
        )}
      </Row>
      {a && bp !== null && bp !== a.commission_rate_bp && <p role="status" className="-mt-1 text-[13px] text-muted-foreground">Vaut pour les prochains voyages. Ceux déjà vendus gardent leur taux.</p>}
      {!hasAccount && (!a || a.active) && (
        <label className="flex cursor-pointer items-start gap-3 py-1">
          <Checkbox checked={access} onCheckedChange={(on) => setAccess(on === true)} aria-describedby={`${id}-acces`} className="mt-0.5" />
          <span className="text-sm font-medium">
            Donner un accès au CRM
            <span id={`${id}-acces`} className="block text-[13px] font-normal text-muted-foreground">Un email part avec un lien pour choisir son mot de passe. Cette personne ne voit que ses clients.</span>
          </span>
        </label>
      )}
    </FormDialog>
  );
}
