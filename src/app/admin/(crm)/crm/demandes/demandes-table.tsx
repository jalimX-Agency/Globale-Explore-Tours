"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ContactHeader, DeleteButton, Inbox } from "@/components/admin/inbox";
import { Segmented } from "@/components/admin/editor/list";
import { TrustpilotInviteButton } from "@/components/admin/trustpilot-invite-button";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { frDate, isPast, type SiteRequest } from "@/lib/crm-types";
import { deleteRequest, moveRequest } from "./actions";
import { DemandeDetails, parseNotes } from "./demande-details";

const STAGES = [
  { value: "nouveau", label: "Nouvelles" },
  { value: "a_contacter", label: "À contacter" },
  { value: "en_discussion", label: "En discussion" },
  { value: "devis_envoye", label: "Devis envoyé" },
  { value: "gagne", label: "Gagnées" },
  { value: "perdu", label: "Perdues" },
];

type Row = Omit<SiteRequest, "id"> & { id: string; requestId: number };

export function DemandesTable({ data }: { data: SiteRequest[] }) {
  // Local copy so a change shows at once, without waiting for the page.
  const [rows, setRows] = useState<Row[]>(() => data.map((r) => ({ ...r, id: String(r.id), requestId: r.id })));

  async function move(row: Row, stage: string, reason?: string) {
    try {
      const result = await moveRequest(row.requestId, stage, reason);
      if (!result.ok) return void toast.error(result.error);
      const next = result.request;
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, ...next, id: r.id, contact_id: r.contact_id } : r)));
      toast.success(`Étape : ${next.stage_label}`);
    } catch {
      toast.error("Impossible de changer l'étape");
    }
  }

  async function remove(row: Row) {
    try {
      const result = await deleteRequest(row.requestId);
      if (!result.ok) return void toast.error(result.error);
      setRows((prev) => prev.filter((r) => r.id !== row.id));
      toast.success("Demande supprimée");
    } catch {
      toast.error("Impossible de supprimer la demande");
    }
  }

  const travellers = (r: Row) => (r.travelers_count ? `${r.travelers_count} voyageur${r.travelers_count > 1 ? "s" : ""}` : "");

  return (
    <Inbox
      items={rows}
      filters={[
        ...STAGES.map((s) => ({ ...s, match: (r: Row) => r.stage === s.value })),
        { value: "all", label: "Toutes", match: () => true },
      ]}
      defaultFilter="nouveau"
      searchPlaceholder="Rechercher un nom, un email, une destination..."
      searchText={(r) => `${r.contact_name} ${r.contact_email ?? ""} ${r.contact_phone ?? ""} ${r.destination ?? ""}`}
      row={(r) => ({
        name: r.contact_name,
        line: [r.destination ?? "Sur mesure", travellers(r)].filter(Boolean).join(" · "),
        date: frDate(r.created_at),
        marked: r.stage === "nouveau",
        tag: r.stage_label,
      })}
      emptyText="Aucune demande à cette étape."
    >
      {(r) => {
        const notes = parseNotes(r.notes);
        const via = notes.fields["Connu via"];
        return (
        <>
          <ContactHeader
            name={r.contact_name}
            email={r.contact_email ?? ""}
            phone={r.contact_phone ?? ""}
            date={frDate(r.created_at)}
            summary={`Reçue le ${frDate(r.created_at)}${via ? ` · via ${via}` : ""}`}
            subject={r.destination ? `Votre demande : ${r.destination}` : "Votre demande de voyage"}
          />
          <StageControl row={r} onMove={move} />
          <DemandeDetails request={{ ...r, id: r.requestId }} notes={notes} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <Link href={`/admin/crm/prospects/${r.contact_id}`} className="text-sm font-semibold underline underline-offset-4">
              Ouvrir la fiche prospect
            </Link>
            <DeleteButton
              title="Supprimer cette demande ?"
              description={`Cette action est irréversible. La demande de ${r.contact_name} sera supprimée ; sa fiche reste dans les prospects.`}
              onConfirm={() => remove(r)}
            />
          </div>
        </>
        );
      }}
    </Inbox>
  );
}

// Only the steps the CRM allows from here are offered; "Perdu" first asks why.
function StageControl({ row, onMove }: { row: Row; onMove: (row: Row, stage: string, reason?: string) => Promise<void> }) {
  const [losing, setLosing] = useState(false);
  const [reason, setReason] = useState("");

  return (
    <div className="space-y-3 rounded-lg border border-line bg-card px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs text-muted-foreground">Étape</span>
        <Segmented
          label="Étape de la demande"
          value={row.stage}
          onChange={(stage) => {
            setLosing(stage === "perdu" && row.stage !== "perdu");
            if (stage !== "perdu" && stage !== row.stage) void onMove(row, stage);
          }}
          options={[{ value: row.stage, label: row.stage_label }, ...row.allowed_next]}
        />
        {row.stage === "gagne" && row.contact_email && (
          <TrustpilotInviteButton email={row.contact_email} name={row.contact_name} referenceId={row.id} />
        )}
        {row.next_follow_up_at && (
          <span className={`ml-auto text-sm ${isPast(row.next_follow_up_at) ? "text-destructive" : ""}`}>
            À relancer le <strong>{frDate(row.next_follow_up_at)}</strong>
          </span>
        )}
      </div>
      {row.lost_reason && <p className="text-sm">Motif de perte : {row.lost_reason}</p>}
      {losing && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setLosing(false);
            void onMove(row, "perdu", reason);
          }}
        >
          <Input aria-label="Motif de perte" placeholder="Pourquoi est-elle perdue ?" value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus className="max-w-xs" />
          <Button type="submit" size="sm">Marquer perdue</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setLosing(false)}>Annuler</Button>
        </form>
      )}
    </div>
  );
}
