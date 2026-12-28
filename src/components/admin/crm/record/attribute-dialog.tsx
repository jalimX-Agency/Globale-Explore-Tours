"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { BroughtBy } from "@/lib/crm-types";
import { commissionOf } from "@/lib/commission";
import { frDay } from "@/lib/quote";
import { money } from "@/lib/trip";
import { attributeContact } from "@/app/admin/(crm)/crm/apporteurs/actions";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { fieldBase } from "@/components/admin/ui/field";
import { cn } from "@/lib/utils";
import { Label } from "../inline-editor";
import { FormDialog, type DialogProps } from "./form-dialog";

/** Who brought this client. Trips already sold stay where they are unless they are ticked. */
export function AttributeDialog({ contactId, by, ...props }: DialogProps & { contactId: number; by: BroughtBy }) {
  const [first] = useState(by); // the page behind refreshes while the window closes
  const [to, setTo] = useState<number | null>(first.now?.id ?? null);
  const [ticked, setTicked] = useState<number[]>([]);
  const person = first.choices.find((p) => p.id === to);
  const trips = first.trips.filter((t) => t.apporteur_id !== to);
  const moved = trips.filter((t) => ticked.includes(t.id)).map((t) => t.id);
  const changed = to !== (first.now?.id ?? null) || moved.length > 0;

  return (
    <FormDialog
      {...props}
      title="Qui a apporté ce client ?"
      submit="Enregistrer"
      dirty={changed}
      save={async () => (changed ? attributeContact(contactId, to, moved) : { ok: true })}
      onSaved={() => {
        if (changed) toast.success(person ? `Client confié à ${person.name}.` : "Client de l'agence.");
        props.onClose();
      }}
    >
      <Label text="Apporteur">
        <select value={to ?? ""} onChange={(e) => { setTo(Number(e.target.value) || null); setTicked([]); }} autoFocus className={cn(fieldBase, "h-9 max-lg:h-11 max-lg:text-base")}>
          <option value="">Personne : client de l&apos;agence</option>
          {first.choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          {first.now && !first.now.active && <option value={first.now.id} disabled>{first.now.name} (désactivé)</option>}
        </select>
      </Label>
      <p role="status" className="-mt-1 text-[13px] text-muted-foreground">
        {person ? `${person.name} verra cette fiche et ses demandes en cours, et touchera sa commission sur les prochains voyages.` : "Aucune commission sur les prochains voyages. Seule la direction voit cette fiche."}
      </p>
      {trips.length > 0 && (
        <fieldset className="space-y-1">
          <legend className="mb-1 text-[13px] font-medium">Changer aussi ces voyages déjà vendus ?</legend>
          {trips.map((t) => (
            <label key={t.id} className="flex cursor-pointer items-start gap-3 py-1.5">
              <Checkbox checked={ticked.includes(t.id)} onCheckedChange={(on) => setTicked((x) => (on === true ? [...x, t.id] : x.filter((i) => i !== t.id)))} className="mt-0.5" />
              <span className="min-w-0 text-sm">
                {t.destination ?? "Voyage"}{t.departure_on && `, départ le ${frDay(t.departure_on)}`}
                <span className="block text-[13px] text-muted-foreground">
                  {person ? `Commission de ${money(commissionOf(t.total_cents, person.commission_rate_bp))} pour ${person.name}` : "Plus de commission"}. Aujourd&apos;hui : {t.apporteur_name ?? "personne"}.
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </FormDialog>
  );
}
