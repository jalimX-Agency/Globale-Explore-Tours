"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { CommissionLine, PayoutMethod } from "@/lib/crm-types";
import { sumOf } from "@/lib/commission";
import { today } from "@/lib/quote";
import { METHODS, money } from "@/lib/trip";
import { deletePayout, payCommissions } from "@/app/admin/(crm)/crm/apporteurs/actions";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { fieldBase } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";
import { Label } from "../inline-editor";
import { FormDialog, type DialogProps } from "../record/form-dialog";
import { Row } from "../trip/dialogs";

/** Notes a transfer already made. The amount comes from the trips: it is never typed. */
export function PayDialog({ person, lines, onSaved, ...props }: DialogProps & { person: { id: number; name: string; email: string | null }; lines: CommissionLine[]; onSaved: () => void }) {
  const [shown] = useState(lines); // the page behind refreshes while the window closes
  const total = sumOf(shown);
  const [on, setOn] = useState(today());
  const [method, setMethod] = useState<PayoutMethod>("virement");
  const [invoice, setInvoice] = useState("");
  const [tell, setTell] = useState(!!person.email);
  const [checked, setChecked] = useState(false);
  const wrong = !on || on > today();

  async function undo(payout: number) {
    try {
      const res = await deletePayout(person.id, payout);
      if (res.ok) toast.success("C'est défait : à verser de nouveau.");
      else toast.error(res.error);
    } catch {
      toast.error("Le CRM n'a pas répondu. Le versement est toujours noté.");
    }
  }

  return (
    <FormDialog
      {...props}
      title={`Verser à ${person.name}`}
      submit="Noter le versement"
      dirty={invoice.trim() !== ""}
      check={() => { setChecked(true); return !wrong; }}
      save={() => payCommissions(person.id, { trip_ids: shown.map((l) => l.trip_id), expected_cents: total, paid_on: on, method, invoice_number: invoice.trim() || null }, tell)}
      onSaved={(saved) => {
        const action = { label: "Défaire", onClick: () => void undo(saved.id!) };
        if (saved.mailed === false) toast.error("Versement noté, mais l'email n'est pas parti.", { action });
        else toast.success(`${money(total)} notés pour ${person.name}.`, { action, duration: 8000 });
        onSaved();
      }}
    >
      <div className="rounded-lg border border-line bg-sunken/60 px-3.5 py-3 text-sm">
        <ul className="max-h-48 space-y-1.5 overflow-y-auto">
          {shown.map((l) => (
            <li key={l.trip_id} className="flex justify-between gap-4">
              <span className="min-w-0">{l.amount_cents < 0 && "Reprise : "}{l.client}{l.destination && <span className="text-muted-foreground"> · {l.destination}</span>}</span>
              <span className={cn("shrink-0 tabular-nums", l.amount_cents < 0 && "text-destructive")}>{money(l.amount_cents)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex justify-between gap-4 border-t border-line pt-2 text-base font-semibold"><span>Total</span><span className="tabular-nums">{money(total)}</span></p>
      </div>
      <p className="text-[13px] text-muted-foreground">Le CRM n&apos;envoie pas d&apos;argent : faites le virement, puis notez-le ici.</p>
      <div className="grid grid-cols-2 items-start gap-3">
        <Row label="Versé le" error={checked && wrong ? "Choisissez aujourd'hui ou une date passée." : undefined}>
          {(p) => <Input {...p} type="date" max={today()} value={on} onChange={(e) => setOn(e.target.value)} />}
        </Row>
        <Label text="Moyen">
          <select value={method} onChange={(e) => setMethod(e.target.value as PayoutMethod)} className={cn(fieldBase, "h-9 max-lg:h-11 max-lg:text-base")}>
            {METHODS.filter((m) => m.value !== "carte").map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </Label>
      </div>
      <Label text="N° de sa facture (facultatif)"><Input value={invoice} maxLength={60} autoComplete="off" onChange={(e) => setInvoice(e.target.value)} /></Label>
      {person.email && (
        <label className="flex cursor-pointer items-center gap-3 py-1 text-sm">
          <Checkbox checked={tell} onCheckedChange={(v) => setTell(v === true)} />
          <span className="min-w-0">Prévenir par email <span className="break-all text-muted-foreground">({person.email})</span></span>
        </label>
      )}
    </FormDialog>
  );
}
