"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import type { PartnerRow } from "@/lib/crm-types";
import { roleText } from "@/lib/partner";
import { count } from "@/lib/trip";
import { DataTable } from "@/components/admin/data-table";
import { useListParams } from "@/components/admin/list-params";
import { PageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";
import { PartnerDialog } from "./partner-dialog";
import { ConfirmArchive, ConfirmErase, usePartners } from "./use-partners";

type Row = Omit<PartnerRow, "id"> & { id: string; key: number };

const TABS = [
  { key: "", label: "Toutes", has: (p: Row) => !p.archived },
  { key: "organise", label: "Organisent nos voyages", has: (p: Row) => !p.archived && p.roles.includes("organise") },
  { key: "envoie", label: "Nous envoient des clients", has: (p: Row) => !p.archived && p.roles.includes("envoie") },
  { key: "archives", label: "Archivées", has: (p: Row) => p.archived },
];

export function PartnerTable({ rows: data }: { rows: PartnerRow[] }) {
  const router = useRouter();
  const { params, set } = useListParams();
  const rows: Row[] = data.map((p) => ({ ...p, id: String(p.id), key: p.id }));
  const tab = TABS.find((t) => t.key === params.get("role")) ?? TABS[0];
  const [adding, setAdding] = useState({ n: 0, open: false, name: "" });
  const opener = useRef<HTMLElement | null>(null);
  const add = (name = "") => (e: React.MouseEvent<HTMLElement>) => { opener.current = e.currentTarget; setAdding((x) => ({ n: x.n + 1, open: true, name })); };
  const who = (p: Row) => p.contacts[0];

  return (
    <div className="space-y-4">
      <PageHeader title="Agences partenaires" action={<Button variant="accent" className="max-lg:h-11 max-sm:w-full" onClick={add()}><Plus aria-hidden />Ajouter une agence</Button>} />
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-card px-6 py-14 text-center">
          <p className="font-medium">Aucune agence pour l&apos;instant.</p>
          <p className="mt-1 text-sm text-muted-foreground">Ajoutez les agences qui organisent vos voyages sur place, ou qui vous envoient des clients.</p>
        </div>
      ) : (
        <>
          <div role="group" aria-label="Filtrer les agences" className="flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button key={t.key} type="button" aria-pressed={t === tab} onClick={() => set({ role: t.key, page: null })}
                className={cn("inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border px-3 text-[13px] whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2 focus-visible:outline-none max-lg:h-11",
                  t === tab ? "border-foreground bg-foreground font-medium text-background" : "border-line bg-card text-muted-foreground hover:bg-sunken hover:text-foreground")}>
                {t.label}<span className="text-xs tabular-nums">{rows.filter(t.has).length}</span>
              </button>
            ))}
          </div>
          <DataTable
            key={tab.key} // the ticks belong to one filter
            data={rows.filter(tab.has)}
            noun={["agence", "agences"]}
            feminine
            searchPlaceholder="Agence, pays ou contact"
            getSearchText={(p) => [p.name, p.country, ...p.contacts.flatMap((c) => [c.name, c.phone, c.email])].filter(Boolean).join(" ")}
            rowHref={(p) => `/admin/crm/agences/${p.id}`}
            pageSizeOptions={[25, 50]}
            none={tab.key === "archives" ? "Aucune agence archivée." : "Aucune agence ici."}
            onNoMatch={(q) => <Button variant="link" className="max-lg:h-11" onClick={add(q)}>Ajouter « {q} »</Button>}
            columns={[
              { header: "Agence", cell: (p) => <><span className="block font-medium">{p.name}</span>{p.country && <span className="block text-xs text-muted-foreground">{p.country}</span>}</> },
              { header: "Contact", cell: (p) => who(p) ? <><span className="block">{who(p).name}</span><span className="block text-xs text-muted-foreground tabular-nums">{who(p).phone ?? who(p).email}</span></> : <span className="text-muted-foreground">—</span> },
              { header: "Rôle", cell: (p) => <span className="text-[13px] text-muted-foreground">{roleText(p.roles).map((r) => <span key={r} className="block">{r}</span>)}</span> },
              { header: "Dossiers", cell: (p) => p.trips ? <>{p.trips}{p.running > 0 && <span className="block text-xs text-muted-foreground">{p.running} en cours</span>}</> : <span className="text-muted-foreground">—</span>, className: "tabular-nums" },
            ]}
            card={(p) => ({
              title: p.name,
              meta: <>{[p.country, ...roleText(p.roles)].filter(Boolean).join(" · ")}<span className="block tabular-nums">{p.trips ? `${count(p.trips, "dossier")}${p.running ? `, ${p.running} en cours` : ""}` : "Aucun dossier"}</span></>,
            })}
            bulk={(chosen, clear) => <Bulk chosen={chosen} clear={clear} archived={tab.key === "archives"} />}
          />
        </>
      )}
      <PartnerDialog
        key={`add-${adding.n}`}
        name={adding.name}
        open={adding.open}
        onClose={() => setAdding((x) => ({ ...x, open: false }))}
        finalFocus={() => (opener.current?.isConnected ? opener.current : true)}
        onSaved={(res) => { setAdding((x) => ({ ...x, open: false })); if (res.partner) router.push(`/admin/crm/agences/${res.partner.id}`); }}
      />
    </div>
  );
}

function Bulk({ chosen, clear, archived }: { chosen: Row[]; clear: () => void; archived: boolean }) {
  const [asking, setAsking] = useState<"archive" | "delete" | null>(null);
  const { run, pending } = usePartners(clear);
  const list = chosen.map((p) => ({ ...p, id: p.key }));
  const go = (action: "archive" | "delete") => { setAsking(null); run(list, action); };
  return (
    <>
      {archived
        ? <Button size="sm" variant="outline" disabled={pending} onClick={() => run(list, "restore")}><span>Remettre<span className="max-sm:sr-only"> dans la liste</span></span></Button>
        : <Button size="sm" variant="outline" disabled={pending} onClick={() => (list.some((p) => p.running) ? setAsking("archive") : go("archive"))}>Archiver</Button>}
      {list.some((p) => !p.trips) && <Button size="sm" variant="destructive" disabled={pending} onClick={() => setAsking("delete")}>Supprimer</Button>}
      {asking === "archive" && <ConfirmArchive list={list} onClose={() => setAsking(null)} onConfirm={() => go("archive")} />}
      {asking === "delete" && <ConfirmErase list={list} onClose={() => setAsking(null)} onConfirm={() => go("delete")} />}
    </>
  );
}
