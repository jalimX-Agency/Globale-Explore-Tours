"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { ROLES, ahead, daysLeft, isAdminRole, shortDay, unprotected, when, type Person } from "@/lib/account";
import { DataTable } from "@/components/admin/data-table";
import { PageHeader } from "@/components/admin/page-header";
import { Chip } from "@/components/admin/ds/chip";
import { Button } from "@/components/admin/ui/button";
import { AddDialog, CutDialog, EditDialog, PersonDialog, ResetDialog, useTeam } from "./team-dialogs";

type Row = Omit<Person, "id"> & { id: string; key: number };
type Open = { what: "add" } | { what: "person" | "edit" | "reset"; who: Person } | { what: "cut"; who: Person[]; clear?: () => void };

function Protection({ p }: { p: Pick<Person, "role" | "two_factor" | "by_email" | "access" | "due_at"> }) {
  if (p.access !== "used") return <Chip tone="warn">{{ invited: "Invitation envoyée", expired: "Invitation expirée", never: "Invitation à envoyer" }[p.access]}</Chip>;
  if (p.two_factor) return <Chip tone="money">{p.by_email ? "Active, par email" : "Active"}</Chip>;
  if (!isAdminRole(p.role)) return <span className="text-[13px] text-muted-foreground">Facultative</span>;
  return <Chip tone="warn">{ahead(p.due_at) ? `À activer avant le ${shortDay(p.due_at)}` : "À activer en entrant"}</Chip>;
}

export function TeamList({ people }: { people: Person[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<Open | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const team = useTeam();
  const inside = people.filter((p) => p.active);
  const outside = people.filter((p) => !p.active);
  const open2fa = inside.filter(unprotected);
  const mine = open2fa.find((p) => p.me);
  const others = open2fa.filter((p) => !p.me);
  const soon = others.map((p) => p.due_at).filter(ahead).sort()[0];

  const show = (next: Open) => { opener.current = document.activeElement as HTMLElement | null; setOpen(next); };
  const back = { onClose: () => setOpen(null), finalFocus: () => (opener.current?.isConnected ? opener.current : true) as HTMLElement | true };
  const person = (r: Row): Person => ({ ...r, id: r.key });
  const last = (p: Pick<Person, "last_login_at">) => (p.last_login_at ? when(p.last_login_at) : "Jamais connecté");

  return (
    <div className="space-y-5">
      <PageHeader
        title="Équipe et accès"
        description="Qui peut entrer dans le CRM, et avec quels droits."
        action={<Button variant="accent" className="max-lg:h-11 max-sm:w-full" onClick={() => show({ what: "add" })}><Plus aria-hidden />Ajouter une personne</Button>}
      />

      {mine && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--color-status-warning-soft)] px-4 py-3 text-sm text-[var(--color-status-warning-text)]">
          <p suppressHydrationWarning>Votre propre accès n&apos;a pas encore la double vérification{ahead(mine.due_at) ? `. Il vous reste ${daysLeft(mine.due_at)} jour${daysLeft(mine.due_at) > 1 ? "s" : ""}.` : "."}</p>
          <Link href="/admin/profil#verification" className="inline-flex items-center font-medium underline underline-offset-4 max-lg:min-h-11">L&apos;activer</Link>
        </div>
      )}
      {others.length > 0 && (
        <p className="rounded-xl border border-line bg-card px-4 py-3 text-sm" suppressHydrationWarning>
          <strong className="font-semibold">{others.map((p) => p.name).join(", ")}</strong> {others.length > 1 ? "n'ont" : "n'a"} pas encore activé la double vérification. {soon ? `Elle devient obligatoire le ${shortDay(soon)}.` : "Elle sera demandée à la prochaine connexion."}
        </p>
      )}

      <DataTable<Row>
        data={inside.map((p) => ({ ...p, id: String(p.id), key: p.id }))}
        noun={["personne", "personnes"]}
        feminine
        noSearch={inside.length <= 10}
        searchPlaceholder="Nom ou email"
        getSearchText={(p) => `${p.name} ${p.email}`}
        pageSizeOptions={[50]}
        selectable={(p) => !p.me}
        onRowClick={(r) => (r.me ? router.push("/admin/profil") : show({ what: "person", who: person(r) }))}
        columns={[
          { header: "Personne", cell: (p) => <><span className="block font-medium">{p.name}{p.me && " (vous)"}</span><span className="block text-xs text-muted-foreground">{p.email}</span></> },
          { header: "Rôle", cell: (p) => ROLES[p.role].label },
          { header: "Double vérification", cell: (p) => <Protection p={p} /> },
          { header: "Dernière connexion", cell: (p) => <span suppressHydrationWarning>{last(p)}</span>, className: "tabular-nums" },
        ]}
        card={(p) => ({
          title: p.name + (p.me ? " (vous)" : ""),
          meta: <><span className="block break-all">{p.email}</span><span className="block" suppressHydrationWarning>{ROLES[p.role].label} · {last(p)}</span><span className="mt-1 block">{p.access === "used" && !p.two_factor && !isAdminRole(p.role) ? null : <Protection p={p} />}</span></>,
        })}
        bulk={(chosen, clear) => {
          const who = chosen.map(person);
          return (
            <>
              {who.some((p) => p.access === "used") && <Button size="sm" variant="outline" disabled={team.pending} onClick={() => team.signOut(who.filter((p) => p.access === "used"), clear)}>Déconnecter</Button>}
              <Button size="sm" variant="destructive" disabled={team.pending} onClick={() => show({ what: "cut", who, clear })}>Couper l&apos;accès</Button>
            </>
          );
        }}
      />

      {outside.length > 0 && (
        <section aria-labelledby="coupes">
          <h2 id="coupes" className="eyebrow">Accès coupés</h2>
          <p className="mt-1 mb-2 text-[13px] text-muted-foreground">Leur travail et leur nom restent dans le CRM.</p>
          <ul className="divide-y divide-line rounded-xl border border-line bg-card text-sm">
            {outside.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0"><span className="block font-medium">{p.name}</span><span className="block text-[13px] break-all text-muted-foreground">{p.email} · {ROLES[p.role].label}</span></span>
                <Button size="sm" variant="outline" className="shrink-0 max-lg:min-h-11" disabled={team.pending} aria-label={`Rétablir l'accès de ${p.name}`} onClick={() => team.restore(p)}>Rétablir</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {open?.what === "add" && <AddDialog {...back} />}
      {open?.what === "person" && (
        <PersonDialog {...back} p={open.who} team={team} go={(what) => setOpen(what === "cut" ? { what, who: [open.who] } : { what, who: open.who })} />
      )}
      {open?.what === "edit" && <EditDialog {...back} p={open.who} />}
      {open?.what === "reset" && <ResetDialog {...back} p={open.who} />}
      {open?.what === "cut" && <CutDialog people={open.who} heirs={inside.filter((p) => isAdminRole(p.role) && p.access === "used" && !open.who.some((x) => x.id === p.id))} onClose={back.onClose} onConfirm={(to) => { const { who, clear } = open; setOpen(null); team.cut(who, to, clear); }} />}
    </div>
  );
}
