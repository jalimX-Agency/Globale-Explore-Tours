"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import type { ContactDetail } from "@/lib/crm-types";
import { updateContact } from "@/app/admin/(crm)/crm/actions";
import { fieldBase } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { cn } from "@/lib/utils";
import { CIVILITIES, LANGUAGES } from "../fields";
import { Label } from "../inline-editor";
import { FormDialog, type DialogProps } from "./form-dialog";

const KEYS = ["civility", "first_name", "last_name", "email", "phone", "whatsapp", "address", "country", "nationality", "language"] as const;
export type ContactKey = (typeof KEYS)[number];
type Values = Record<ContactKey, string>;

/** Who the person is and how to reach them. `focus`: the field that was asked for. */
export function ContactDialog({ c, focus, ...props }: DialogProps & { c: ContactDetail; focus?: ContactKey }) {
  const id = useId();
  const [first] = useState(() => Object.fromEntries(KEYS.map((k) => [k, c[k] ?? ""])) as Values);
  const [v, setV] = useState(first);

  const errors: Partial<Record<ContactKey, string>> = {
    last_name: v.last_name.trim() ? undefined : "Le nom est obligatoire.",
    email: v.email.trim()
      ? /^\S+@\S+\.\S+$/.test(v.email.trim()) ? undefined : "Cette adresse semble incomplète."
      : v.phone.trim() ? undefined : "Gardez un email ou un téléphone.",
  };
  const [checked, setChecked] = useState(false);
  const set = (k: ContactKey) => (e: { target: { value: string } }) => setV((p) => ({ ...p, [k]: e.target.value }));
  const text = (k: ContactKey, label: string, props: React.ComponentProps<typeof Input> = {}) => {
    const error = checked ? errors[k] : undefined;
    return (
      <Label text={label}>
        <Input value={v[k]} onChange={set(k)} maxLength={255} autoComplete="off" autoFocus={k === focus} aria-invalid={!!error} aria-describedby={error ? `${id}-${k}` : undefined} {...props} />
        {error && <span id={`${id}-${k}`} role="alert" className="text-[13px] text-destructive">{error}</span>}
      </Label>
    );
  };
  const select = (k: ContactKey, label: string, options: readonly { value: string; label: string }[]) => (
    <Label text={label}>
      <select value={v[k]} onChange={set(k)} className={cn(fieldBase, "h-9 max-lg:h-11 max-lg:text-base")}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Label>
  );

  return (
    <FormDialog
      {...props}
      title="Coordonnées"
      submit="Enregistrer"
      dirty={KEYS.some((k) => v[k].trim() !== first[k].trim())}
      check={() => { setChecked(true); return !errors.last_name && !errors.email; }}
      save={() => {
        const f = new FormData();
        KEYS.forEach((k) => f.set(k, v[k]));
        return updateContact(c.id, {}, f);
      }}
      onSaved={() => { toast.success("Coordonnées enregistrées."); props.onClose(); }}
    >
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3">{select("civility", "Civilité", CIVILITIES)}{text("first_name", "Prénom")}</div>
        {text("last_name", "Nom", { required: true })}
        {text("phone", "Téléphone", { type: "tel", maxLength: 40 })}
        {text("whatsapp", "WhatsApp", { type: "tel", maxLength: 40, placeholder: "Si différent du téléphone" })}
        {text("email", "Email", { type: "email" })}
        {select("language", "Langue", LANGUAGES)}
        {text("country", "Pays", { maxLength: 100 })}
        {text("nationality", "Nationalité", { maxLength: 100 })}
      </div>
      <Label text="Adresse">
        <Textarea value={v.address} onChange={set("address")} maxLength={500} rows={2} placeholder="Imprimée sur les devis" className="min-h-16" />
      </Label>
    </FormDialog>
  );
}
