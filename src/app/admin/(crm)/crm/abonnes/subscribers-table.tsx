"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { ConfirmDelete, listNames } from "@/components/admin/crm/selection";
import { DataTable } from "@/components/admin/data-table";
import { useListParams } from "@/components/admin/list-params";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { frDate, type Subscriber } from "@/lib/crm-types";
import { cn } from "@/lib/utils";
import { deleteSubscribers } from "./actions";

type Row = Omit<Subscriber, "id"> & { id: string };

const STATUS = {
  confirmed: { label: "Confirmé", variant: "success" },
  pending: { label: "En attente", variant: "warning" },
  unsubscribed: { label: "Désinscrit", variant: "secondary" },
} as const;
const LANGUAGE = { fr: "Français", en: "Anglais", es: "Espagnol" };

const CHIPS = [
  { value: null, label: "Confirmés", match: (s: Row) => s.status === "confirmed" },
  { value: "attente", label: "En attente", match: (s: Row) => s.status === "pending" },
  { value: "desinscrits", label: "Désinscrits", match: (s: Row) => s.status === "unsubscribed" },
  { value: "tous", label: "Tous", match: () => true },
];

const HINT: Record<string, string> = {
  attente: "Ces personnes n'ont pas encore cliqué sur le lien reçu par email. Sans réponse, l'adresse s'efface après 30 jours.",
  desinscrits: "Ne leur écrivez plus. L'adresse est gardée 3 ans comme preuve, puis effacée.",
};

const date = (s: Row) => frDate(s.status === "unsubscribed" ? s.unsubscribed_at : s.status === "confirmed" ? s.confirmed_at : s.asked_at);

export function SubscribersTable({ rows: data }: { rows: Subscriber[] }) {
  const rows: Row[] = data.map((s) => ({ ...s, id: String(s.id) }));
  const { params, set } = useListParams();
  const chip = CHIPS.find((c) => c.value === params.get("etat")) ?? CHIPS[0];

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Filtrer les abonnés" className="flex flex-wrap gap-1.5">
        {CHIPS.map((c) => (
          <button
            key={c.label}
            type="button"
            aria-pressed={c === chip}
            onClick={() => set({ etat: c.value, page: null })}
            className={cn(
              "inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border border-line px-3 text-[13px] whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-lg:h-11",
              c === chip ? "border-foreground bg-foreground font-medium text-background" : "bg-card text-muted-foreground hover:bg-sunken hover:text-foreground",
            )}
          >
            {c.label}
            <span className="text-xs tabular-nums">{rows.filter(c.match).length}</span>
          </button>
        ))}
      </div>
      {chip.value && HINT[chip.value] && <p className="text-sm text-muted-foreground">{HINT[chip.value]}</p>}
      <DataTable
        key={chip.label} // the ticks belong to the list they were made in
        data={rows.filter(chip.match)}
        noun={["abonné", "abonnés"]}
        searchPlaceholder="Chercher une adresse"
        getSearchText={(s) => `${s.email} ${s.contact?.name ?? ""}`}
        pageSizeOptions={[25, 50, 100]}
        columns={[
          { header: "Adresse", cell: (s) => <span className="font-medium">{s.email}</span> },
          { header: "Client", cell: (s) => (s.contact ? <ClientLink contact={s.contact} /> : <span className="text-muted-foreground">—</span>) },
          { header: "Langue", cell: (s) => LANGUAGE[s.language] },
          { header: "État", cell: (s) => <Badge variant={STATUS[s.status].variant}>{STATUS[s.status].label}</Badge> },
          { header: "Depuis le", cell: date, className: "tabular-nums" },
        ]}
        card={(s) => ({
          title: s.email,
          meta: (
            <>
              {STATUS[s.status].label} {s.status === "pending" ? "depuis le" : "le"} {date(s)} · {LANGUAGE[s.language]}
              {s.contact && <span className="block"><ClientLink contact={s.contact} className="inline-flex min-h-11 items-center" /></span>}
            </>
          ),
        })}
        bulk={(chosen, clear) => <DeleteChosen chosen={chosen} clear={clear} />}
      />
    </div>
  );
}

function ClientLink({ contact, className }: { contact: NonNullable<Subscriber["contact"]>; className?: string }) {
  return <Link href={`/admin/crm/prospects/${contact.id}`} className={cn("underline underline-offset-4 hover:text-foreground", className)}>{contact.name}</Link>;
}

const s = (n: number) => (n > 1 ? "s" : "");

function DeleteChosen({ chosen, clear }: { chosen: Row[]; clear: () => void }) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const n = chosen.length;

  const remove = () => {
    setAsking(false);
    start(async () => {
      try {
        const res = await deleteSubscribers(chosen.map((c) => Number(c.id)));
        if (res.error !== undefined) return void toast.error(res.error);
        toast.success(`${res.done} abonné${s(res.done)} supprimé${s(res.done)}`);
        clear();
      } catch {
        toast.error("Le CRM n'a pas répondu. Rien n'a été confirmé : réessayez.");
      }
    });
  };

  return (
    <>
      <Button size="sm" variant="destructive" disabled={pending} onClick={() => setAsking(true)}>
        <Trash2 className="size-3.5" aria-hidden />
        Supprimer
      </Button>
      {asking && (
        <ConfirmDelete title={`Supprimer ${n} abonné${s(n)} ?`} onClose={() => setAsking(false)} onConfirm={remove}>
          <p className="[overflow-wrap:anywhere]"><strong className="text-foreground">{listNames(chosen.map((c) => c.email))}</strong> : effacé{s(n)} définitivement. Les fiches clients ne changent pas.</p>
          {chosen.some((c) => c.status === "confirmed") && <p>Pour recevoir de nouveau nos emails, il faudra se réinscrire sur le site.</p>}
        </ConfirmDelete>
      )}
    </>
  );
}
