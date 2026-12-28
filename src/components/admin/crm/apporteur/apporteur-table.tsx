"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import type { ApporteurRow } from "@/lib/crm-types";
import { accessText, rate } from "@/lib/commission";
import { count, money } from "@/lib/trip";
import { DataTable } from "@/components/admin/data-table";
import { Avatar } from "@/components/admin/ds/avatar";
import { PageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/admin/ui/button";
import { ApporteurDialog } from "./apporteur-dialog";
import { CloseAccess, useAccess } from "./close-access";
import { CommissionTotalsRow } from "./commission-parts";
import { PayDialog } from "./pay-dialog";

type Row = Omit<ApporteurRow, "id"> & { id: string; key: number };

export function ApporteurTable({ rows: data }: { rows: ApporteurRow[] }) {
  const router = useRouter();
  const rows: Row[] = data.map((a) => ({ ...a, id: String(a.id), key: a.id }));
  const [adding, setAdding] = useState({ n: 0, open: false });
  const [paying, setPaying] = useState<{ row: Row; n: number; open: boolean } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const finalFocus = () => (opener.current?.isConnected ? opener.current : true) as HTMLElement | true;
  const add = (e: React.MouseEvent<HTMLElement>) => { opener.current = e.currentTarget; setAdding((x) => ({ n: x.n + 1, open: true })); };

  const payButton = (a: Row, className?: string) => a.due_cents > 0 && (
    <Button size="sm" variant="outline" className={className} aria-label={`Verser ${money(a.due_cents)} à ${a.name}`} onClick={(e) => {
      e.stopPropagation(); // the row opens the person
      opener.current = e.currentTarget;
      setPaying((p) => ({ row: a, n: (p?.n ?? 0) + 1, open: true }));
    }}>Verser</Button>
  );
  const due = (a: Row) => a.due_cents === 0 ? <span className="text-muted-foreground">—</span>
    : a.due_cents < 0 ? <span className="text-destructive">{money(a.due_cents)}</span> : <span className="font-semibold">{money(a.due_cents)}</span>;

  return (
    <div className="space-y-4">
      <PageHeader title="Apporteurs" action={<Button variant="accent" className="max-lg:h-11 max-sm:w-full" onClick={add}><Plus aria-hidden />Ajouter un apporteur</Button>} />
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center">
          <p className="font-medium">Aucun apporteur pour l&apos;instant.</p>
          <p className="mt-1 text-sm text-muted-foreground">Ajoutez les personnes qui vous amènent des clients : le CRM calcule leur commission.</p>
        </div>
      ) : (
        <>
          <CommissionTotalsRow t={{
            due_cents: rows.reduce((n, a) => n + Math.max(0, a.due_cents), 0),
            upcoming_cents: rows.reduce((n, a) => n + a.upcoming_cents, 0),
            paid_cents: rows.reduce((n, a) => n + a.paid_cents, 0),
          }} />
          <DataTable
            data={rows}
            noun={["apporteur", "apporteurs"]}
            searchPlaceholder="Chercher un nom"
            getSearchText={(a) => `${a.name} ${a.email ?? ""} ${a.phone ?? ""}`}
            rowHref={(a) => `/admin/crm/apporteurs/${a.id}`}
            pageSizeOptions={[25, 50]}
            columns={[
              { header: "Apporteur", cell: (a) => (
                <span className="flex items-center gap-3">
                  <Avatar name={a.name} />
                  <span className="min-w-0"><span className="block font-medium">{a.name}</span><span className="block text-xs text-muted-foreground">{accessText(a)} · {rate(a.commission_rate_bp)}</span></span>
                </span>
              ) },
              { header: "Clients", cell: (a) => a.clients, className: "tabular-nums" },
              { header: "Devis acceptés", cell: (a) => (a.quotes_sent ? `${a.quotes_accepted} sur ${a.quotes_sent}` : <span className="text-muted-foreground">—</span>), className: "tabular-nums" },
              { header: "À venir", cell: (a) => (a.upcoming_cents ? money(a.upcoming_cents) : <span className="text-muted-foreground">—</span>), className: "tabular-nums" },
              { header: "À verser", cell: due, className: "tabular-nums" },
              { header: "Versement", cell: (a) => payButton(a) },
            ]}
            card={(a) => ({
              title: a.name,
              meta: <>{accessText(a)} · {rate(a.commission_rate_bp)}<span className="block tabular-nums">{count(a.clients, "client")} · {a.due_cents ? <>à verser {due(a)}</> : "rien à verser"}</span></>,
            })}
            cardAction={(a) => payButton(a, "h-11") || <ChevronRight className="mr-2 size-4 text-muted-foreground" aria-hidden />}
            bulk={(chosen, clear) => <CloseChosen chosen={chosen} clear={clear} />}
          />
        </>
      )}
      <ApporteurDialog
        key={`add-${adding.n}`}
        open={adding.open}
        onClose={() => setAdding((x) => ({ ...x, open: false }))}
        finalFocus={finalFocus}
        onSaved={(res) => { setAdding((x) => ({ ...x, open: false })); if (res.id) router.push(`/admin/crm/apporteurs/${res.id}`); }}
      />
      {paying && (
        <PayDialog
          key={`pay-${paying.n}`}
          open={paying.open}
          person={{ id: paying.row.key, name: paying.row.name, email: paying.row.email }}
          lines={paying.row.due}
          finalFocus={finalFocus}
          onClose={() => setPaying((p) => p && { ...p, open: false })}
          onSaved={() => setPaying((p) => p && { ...p, open: false })}
        />
      )}
    </div>
  );
}

function CloseChosen({ chosen, clear }: { chosen: Row[]; clear: () => void }) {
  const [asking, setAsking] = useState(false);
  const { run, pending } = useAccess(clear);
  const people = (active: boolean) => chosen.filter((a) => a.active === active).map((a) => ({ ...a, id: a.key }));
  const [on, off] = [people(true), people(false)];
  return (
    <>
      {off.length > 0 && <Button size="sm" variant="outline" disabled={pending} onClick={() => run(off, true)}>Réactiver{on.length > 0 && ` (${off.length})`}</Button>}
      {on.length > 0 && <Button size="sm" variant="destructive" disabled={pending} onClick={() => setAsking(true)}>Désactiver{off.length > 0 && ` (${on.length})`}</Button>}
      {asking && on.length > 0 && <CloseAccess people={on} onClose={() => setAsking(false)} onConfirm={() => { setAsking(false); run(on, false); }} />}
    </>
  );
}
