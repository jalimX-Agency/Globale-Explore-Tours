"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { ContactHeader, DeleteButton, Inbox } from "@/components/admin/inbox";
import { Segmented } from "@/components/admin/editor/list";
import { TrustpilotInviteButton } from "@/components/admin/trustpilot-invite-button";
import { Chip } from "@/components/admin/ds/chip";
import { LostReason } from "@/components/admin/crm/lost-reason";
import { ConfirmDelete, listNames, PostponeMenu } from "@/components/admin/crm/selection";
import { AlertDialog, AlertDialogContent, AlertDialogTitle } from "@/components/admin/ui/alert-dialog";
import { Button } from "@/components/admin/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/admin/ui/dropdown-menu";
import { followUpLabel, frDate, type SiteRequest } from "@/lib/crm-types";
import { QUOTE_STATUS } from "@/lib/quote";
import { bulkRequests, deleteRequest, moveRequest, type RequestsBulk } from "./actions";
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

const toRows = (data: SiteRequest[]): Row[] => data.map((r) => ({ ...r, id: String(r.id), requestId: r.id }));

export function DemandesTable({ data }: { data: SiteRequest[] }) {
  // Local copy so a change shows at once; the page's own answer then replaces it, keeping the filter and the search.
  const [rows, setRows] = useState<Row[]>(() => toRows(data));
  const [seen, setSeen] = useState(data);
  if (seen !== data) {
    setSeen(data);
    setRows(toRows(data));
  }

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
        line: [r.destination ?? "Sur mesure", travellers(r), r.other_quote && "devis en cours"].filter(Boolean).join(" · "),
        date: frDate(r.created_at),
        marked: r.stage === "nouveau",
        tag: r.stage_label,
      })}
      emptyText="Aucune demande à cette étape."
      feminine
      bulk={(chosen, clear) => <BulkActions chosen={chosen} clear={clear} setRows={setRows} />}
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
          {r.other_quote && (
            <p className="rounded-lg bg-[var(--color-status-warning-soft)] px-4 py-3 text-sm text-[var(--color-status-warning-text)]">
              Devis déjà en cours pour ce client : {r.other_quote.destination ?? "destination à préciser"}, {QUOTE_STATUS[r.other_quote.status].label.toLowerCase()}.{" "}
              <Link href={`/admin/crm/devis/${r.other_quote.id}`} className="inline-block font-semibold underline underline-offset-4 max-lg:py-2">Voir le devis {r.other_quote.reference}</Link>
            </p>
          )}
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

const s = (n: number) => (n > 1 ? "s" : "");

function BulkActions({ chosen, clear, setRows }: { chosen: Row[]; clear: () => void; setRows: React.Dispatch<React.SetStateAction<Row[]>> }) {
  const [asking, setAsking] = useState<"lost" | "delete" | null>(null);
  const [pending, start] = useTransition();
  const active = chosen.filter((r) => r.stage !== "gagne" && r.stage !== "perdu");
  // Only the steps every ticked request can take. A sent quote and a win are recorded client by client.
  const steps = chosen[0].allowed_next.filter(
    ({ value }) => value !== "devis_envoye" && value !== "gagne" && chosen.every((r) => r.allowed_next.some((n) => n.value === value))
  );
  const quoted = chosen.filter((r) => r.has_quote);
  const free = chosen.filter((r) => !r.has_quote);
  const names = (rows: Row[]) => listNames(rows.map((r) => r.contact_name));

  const run = (rows: Row[], what: RequestsBulk, said: (n: number) => string, left: string) => {
    setAsking(null);
    start(async () => {
      try {
        const res = await bulkRequests(rows.map((r) => r.requestId), what);
        if (res.error !== undefined) return void toast.error(res.error);
        const changed = new Map(res.requests.map((r) => [r.id, r]));
        const gone = what.action === "delete" ? rows.filter((r) => !res.kept.includes(r.contact_name)).map((r) => r.id) : [];
        setRows((prev) =>
          prev.filter((r) => !gone.includes(r.id)).map((r) => ({ ...r, ...changed.get(r.requestId), id: r.id, contact_id: r.contact_id }))
        );
        if (res.done) toast.success(said(res.done));
        if (res.kept.length) toast.warning(`${left} : ${listNames(res.kept)}`, { duration: 10000 });
        clear();
      } catch {
        toast.error("Le CRM n'a pas répondu. Rien n'a été confirmé : réessayez.");
      }
    });
  };
  const move = (stage: string, label: string, reason?: string) =>
    run(chosen, { action: "stage", stage, reason }, (n) => `${n} demande${s(n)} : ${label}`, "Étape déjà changée entre-temps");

  return (
    <>
      {active.length > 0 && (
        <PostponeMenu
          disabled={pending}
          onPick={(days) => run(active, { action: "follow_up", days }, (n) => `Relance reportée : ${n} demande${s(n)}`, "Demande close, sans relance")}
        />
      )}
      {steps.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger disabled={pending} render={<Button size="sm" variant="outline" />}>Étape</DropdownMenuTrigger>
          <DropdownMenuContent side="top" className="w-44">
            {steps.map((step) => (
              <DropdownMenuItem key={step.value} onClick={() => (step.value === "perdu" ? setAsking("lost") : move(step.value, step.label))}>
                {step.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button size="sm" variant="destructive" className="max-sm:min-w-11" disabled={pending} onClick={() => setAsking("delete")}>
        <Trash2 className="size-3.5" aria-hidden />
        <span className="max-sm:sr-only">Supprimer</span>
      </Button>

      {asking === "lost" && (
        <AlertDialog open onOpenChange={(open) => !open && setAsking(null)}>
          <AlertDialogContent>
            <AlertDialogTitle>Classer {chosen.length} demande{s(chosen.length)} en « Perdu »</AlertDialogTitle>
            <LostReason
              question={chosen.length > 1 ? "Pour quel motif ? Il vaut pour toutes." : undefined}
              confirmLabel={chosen.length > 1 ? "Marquer perdues" : undefined}
              onConfirm={(reason) => move("perdu", "Perdu", reason)}
              onCancel={() => setAsking(null)}
            />
          </AlertDialogContent>
        </AlertDialog>
      )}
      {asking === "delete" && (
        <ConfirmDelete
          title={free.length ? `Supprimer ${free.length} demande${s(free.length)} ?` : "Rien à supprimer ici"}
          onClose={() => setAsking(null)}
          onConfirm={
            free.length
              ? () => run(free, { action: "delete" }, (n) => `${n} demande${s(n)} supprimée${s(n)}`, "Conservée, un devis existe")
              : undefined
          }
        >
          {free.length > 0 && (
            <p><strong className="text-foreground">{names(free)}</strong> : effacée{s(free.length)} définitivement. {free.length > 1 ? "Leurs fiches restent" : "Sa fiche reste"} dans les prospects.</p>
          )}
          {quoted.length > 0 && (
            <p><strong className="text-foreground">{names(quoted)}</strong> : un devis existe, conservée{s(quoted.length)}. Pour {quoted.length > 1 ? "les" : "la"} fermer, passez par « Étape », puis « Perdu ».</p>
          )}
        </ConfirmDelete>
      )}
    </>
  );
}

// Only the steps the CRM allows from here are offered; "Perdu" first asks why.
function StageControl({ row, onMove }: { row: Row; onMove: (row: Row, stage: string, reason?: string) => Promise<void> }) {
  const [losing, setLosing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const follow = row.stage !== "gagne" && row.stage !== "perdu" && row.next_follow_up_at ? followUpLabel(row.next_follow_up_at) : null;

  return (
    <div ref={root} className="space-y-3 rounded-lg border border-line bg-card px-4 py-3">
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
        {follow && (
          <span className="ml-auto inline-flex items-center gap-2 text-sm">
            Relance <Chip tone={follow.tone}>{follow.text}</Chip>
          </span>
        )}
      </div>
      {row.lost_reason && <p className="text-sm">Motif de perte : {row.lost_reason}</p>}
      {losing && (
        <div className="max-w-lg rounded-lg bg-sunken p-3">
          <LostReason
            onConfirm={(reason) => {
              setLosing(false);
              void onMove(row, "perdu", reason);
            }}
            onCancel={() => {
              setLosing(false);
              root.current?.querySelector<HTMLButtonElement>("[aria-pressed]:last-of-type")?.focus(); // back on "Perdu"
            }}
          />
        </div>
      )}
    </div>
  );
}
