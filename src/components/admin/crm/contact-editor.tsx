"use client";

import { useId, useState } from "react";
import type { ContactDetail } from "@/lib/crm-types";
import { updateContact } from "@/app/admin/(crm)/crm/actions";
import { fieldBase } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { cn } from "@/lib/utils";
import { CIVILITIES, LANGUAGES } from "./fields";
import { InlineEditor, Label } from "./inline-editor";

const KEYS = ["civility", "first_name", "last_name", "email", "phone", "whatsapp", "address", "country", "nationality", "language"] as const;
type Key = (typeof KEYS)[number];
type Values = Record<Key, string>;

const initial = (c: ContactDetail) => Object.fromEntries(KEYS.map((k) => [k, c[k] ?? ""])) as Values;

/** Who the person is and how to reach them, editable in place like a request. */
export function ContactEditor({ c, view }: { c: ContactDetail; view: React.ReactNode }) {
  const id = useId();
  const [v, setV] = useState<Values>(() => initial(c));
  const start = initial(c);
  const changed = KEYS.filter((k) => v[k].trim() !== start[k].trim());

  // Said while typing, before the CRM has to refuse the save.
  const errors: Partial<Record<Key, string>> = {
    last_name: v.last_name.trim() ? undefined : "Le nom est obligatoire.",
    email: v.email.trim()
      ? /^\S+@\S+\.\S+$/.test(v.email.trim()) ? undefined : "Cette adresse semble incomplète."
      : v.phone.trim() ? undefined : "Gardez un email ou un téléphone.",
  };

  const set = (k: Key) => (e: { target: { value: string } }) => setV((p) => ({ ...p, [k]: e.target.value }));
  const text = (k: Key, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <Label text={label}>
      <Input value={v[k]} onChange={set(k)} maxLength={255} autoComplete="off" aria-invalid={!!errors[k]} aria-describedby={errors[k] ? `${id}-${k}` : undefined} {...props} />
      {errors[k] && <span id={`${id}-${k}`} role="alert" className="text-[13px] text-destructive">{errors[k]}</span>}
    </Label>
  );
  const select = (k: Key, label: string, options: readonly { value: string; label: string }[]) => (
    <Label text={label}>
      <select value={v[k]} onChange={set(k)} className={cn(fieldBase, "h-9")}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Label>
  );

  function save() {
    const fd = new FormData();
    KEYS.forEach((k) => fd.set(k, v[k]));
    return updateContact(c.id, {}, fd);
  }

  return (
    <InlineEditor
      editLabel="Modifier les coordonnées"
      savedLabel="Enregistré"
      head={<h2 className="eyebrow pt-2 !text-foreground">Coordonnées</h2>}
      view={view}
      version={c}
      dirty={changed.length > 0}
      changed={changed}
      onOpen={() => setV(initial(c))}
      save={save}
    >
      {text("last_name", "Nom", { required: true })}
      <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
        {text("first_name", "Prénom")}
        {select("civility", "Civilité", CIVILITIES)}
      </div>
      {text("email", "Email", { type: "email" })}
      {text("phone", "Téléphone", { type: "tel", maxLength: 40 })}
      {text("whatsapp", "WhatsApp", { type: "tel", maxLength: 40, placeholder: "Si différent du téléphone" })}
      <Label text="Adresse">
        <Textarea value={v.address} onChange={set("address")} maxLength={500} rows={2} placeholder="Imprimée sur les devis" className="min-h-16" />
      </Label>
      <div className="grid gap-3 @sm:grid-cols-2">
        {text("country", "Pays", { maxLength: 100 })}
        {text("nationality", "Nationalité", { maxLength: 100 })}
      </div>
      {select("language", "Langue", LANGUAGES)}
    </InlineEditor>
  );
}
