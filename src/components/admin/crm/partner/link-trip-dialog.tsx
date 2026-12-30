"use client";

import { useState } from "react";
import type { PartnerDetail, PartnerRole } from "@/lib/crm-types";
import { linkPartner, tripOptions, type Option } from "@/app/admin/(crm)/crm/agences/actions";
import { FormDialog, type DialogProps } from "../record/form-dialog";
import { Row } from "../trip/dialogs";
import { LinkFields } from "./link-fields";
import { PickInput } from "./pick-input";

type Linked = { ok?: boolean; error?: string; trip?: Option };

/** From an agency's record: which trip it takes part in. */
export function LinkTripDialog({ p, onSaved, ...props }: DialogProps & { p: PartnerDetail; onSaved: (trip: Option) => void }) {
  const [trip, setTrip] = useState<Option | null>(null);
  const [role, setRole] = useState<PartnerRole>(p.roles[0] ?? "organise");
  const [reference, setReference] = useState("");
  const [checked, setChecked] = useState(false);
  return (
    <FormDialog<Linked>
      {...props}
      title={`Lier un dossier à ${p.name}`}
      submit="Lier"
      dirty={!!trip || !!reference.trim()}
      check={() => { setChecked(true); return !!trip; }}
      save={async () => {
        const res = await linkPartner(trip!.value, p.id, { role, reference: reference.trim() || null });
        return res.trip ? { ok: true, trip: trip! } : { error: res.error };
      }}
      onSaved={(res) => onSaved(res.trip!)}
    >
      <Row label="Dossier" error={checked && !trip ? "Choisissez un dossier." : undefined}>
        {(a) => <PickInput {...a} load={() => tripOptions(p.id)} value={trip} onChange={setTrip} none="Aucun voyage en cours à lier." placeholder="Client, destination ou référence" autoFocus />}
      </Row>
      <LinkFields role={role} onRole={setRole} reference={reference} onReference={setReference} />
    </FormDialog>
  );
}
