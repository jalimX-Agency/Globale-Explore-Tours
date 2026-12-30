"use client";

import { useId } from "react";
import type { PartnerRole } from "@/lib/crm-types";
import { PARTNER_ROLES } from "@/lib/partner";
import { Input } from "@/components/admin/ui/input";
import { Choice } from "../record/form-dialog";
import { Row } from "../trip/dialogs";

/** What an agency does in one trip, and the trip's number on its side. */
export function LinkFields({ role, onRole, reference, onReference }: { role: PartnerRole; onRole: (r: PartnerRole) => void; reference: string; onReference: (v: string) => void }) {
  const name = useId();
  return (
    <>
      <Choice legend="Dans ce dossier, l'agence" name={name} value={role} onChange={onRole} options={PARTNER_ROLES.map((r) => ({ value: r.value, label: r.did }))} />
      <Row label="Sa référence (facultatif)">{() => <Input value={reference} onChange={(e) => onReference(e.target.value)} maxLength={60} autoComplete="off" placeholder="Son numéro de réservation" />}</Row>
    </>
  );
}
