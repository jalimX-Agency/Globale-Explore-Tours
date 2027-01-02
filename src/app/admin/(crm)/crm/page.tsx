import Link from "next/link";
import { getServerSession } from "next-auth";
import { CalendarCheck, CalendarClock, CheckCircle2, ListTodo, Mail, Plus, Users } from "lucide-react";
import { authOptions, isCrmOnly } from "@/lib/auth";
import { crmFetch } from "@/lib/crm";
import { inboxCounts } from "@/lib/crm-admin";
import { daysUntil, noticeHref, type CrmTask, type Dashboard } from "@/lib/crm-types";
import { PageHeader } from "@/components/admin/page-header";
import { buttonVariants } from "@/components/admin/ui/button";
import { Kpi } from "@/components/admin/ds/kpi";
import { Panel } from "@/components/admin/ds/panel";
import { DepartureRow } from "@/components/admin/crm/trip/departure-row";
import { cn } from "@/lib/utils";
import { Today, type TodoItem } from "./today";

const FOCUS = "rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2";

export default async function CrmHomePage({ searchParams }: { searchParams: Promise<{ voir?: string }> }) {
  const { voir } = await searchParams;
  // Whose work: one's own unless a colleague, or the whole team, was asked for. The CRM ignores it for an apporteur.
  const owner = voir === "equipe" ? "all" : voir && /^\d+$/.test(voir) ? voir : undefined;
  const apporteur = isCrmOnly(await getServerSession(authOptions));
  const [d, tasks, inbox] = await Promise.all([
    crmFetch<Dashboard>("/dashboard", { query: { owner } }),
    crmFetch<CrmTask[]>("/tasks", { query: { owner_id: owner } }),
    apporteur ? null : inboxCounts(),
  ]);
  const person = d.team?.find((p) => String(p.id) === owner && !p.me);
  const team = !!d.team && owner === "all";
  const first = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const total = d.by_stage.reduce((n, s) => n + s.count, 0) || 1;

  const at = (i: TodoItem) => (i.due ? Date.parse(i.due) : Infinity);
  const items: TodoItem[] = [
    ...d.upcoming_follow_ups.map((r) => ({
      key: `r${r.id}`,
      kind: "follow" as const,
      id: r.id,
      title: r.contact_name,
      detail: [r.destination, r.stage_label, team && r.owner && `pour ${r.owner}`, d.team && !r.owner && "sans responsable"].filter(Boolean).join(" · "),
      href: `/admin/crm/prospects/${r.contact_id}`,
      due: r.next_follow_up_at,
      phone: r.whatsapp ?? r.phone,
      email: r.email,
    })),
    ...tasks.map((t) => ({ key: `t${t.id}`, kind: "task" as const, id: t.id, title: t.title, 
      detail: first([team && `pour ${t.owner}`, t.by && `demandé par ${t.by}`, !t.due_at && "sans date"].filter(Boolean).join(", ")) || (t.contact ? "" : "Tâche"),
      due: t.due_at, href: t.target ? noticeHref(t.target) : undefined, task: t,
    })),
  ].sort((a, b) => at(a) - at(b) || 0);
  // A task without a date is for now: anywhere else it would be forgotten.
  const days = (i: TodoItem) => (i.due ? daysUntil(i.due) : 0);
  const today = items.filter((i) => days(i) <= 0);
  const due = d.follow_ups_due ?? new Set(today.filter((i) => i.kind === "follow").map((i) => i.href)).size;

  // `alert`: something waits behind the number.
  const kpis = [
    { label: "À relancer", value: due, href: "/admin/crm/prospects?filter=a_relancer", icon: CalendarClock, alert: due > 0 },
    ...(apporteur
      ? [
          { label: "En cours", value: d.active_prospects, href: "/admin/crm/pipeline", icon: Users, alert: false },
          { label: "Tâches", value: d.tasks_todo, href: "#a-faire", icon: ListTodo, alert: false },
        ]
      : [
          { label: "Demandes", value: inbox?.requests ?? "—", href: "/admin/crm/demandes", icon: CalendarCheck, alert: !!inbox?.requests },
          { label: "Messages", value: inbox?.messages ?? "—", href: "/admin/crm/messages", icon: Mail, alert: !!inbox?.messages },
        ]),
    { label: "Clients", value: d.clients, href: "/admin/crm/prospects?filter=clients", icon: CheckCircle2, alert: false },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Vue d'ensemble"
        action={
          <Link href="/admin/crm/prospects/new" className={cn(buttonVariants({ variant: "accent" }), "max-lg:h-11")}>
            <Plus className="size-4" aria-hidden />
            Nouveau prospect
          </Link>
        }
      />

      <div data-tour="chiffres" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <Link key={k.label} href={k.href} className={cn("grid", FOCUS)}>
            <Kpi label={k.label} value={k.value} icon={k.icon} tone={k.alert ? "problem" : "neutral"} />
          </Link>
        ))}
      </div>

      <div id="a-faire" className="scroll-mt-20">
        <Today
          today={today}
          tomorrow={items.filter((i) => days(i) === 1)}
          later={items.filter((i) => days(i) > 1)}
          unplanned={person ? 0 : d.missing_follow_up}
          team={d.team}
          view={team ? "equipe" : person ? String(person.id) : ""}
          othersLate={team || person ? 0 : (d.others_late ?? 0)}
        />
      </div>

      {d.departures && (
        <Panel tour="departs" title="Prochains départs" action={<Link href="/admin/crm/dossiers?vue=departs" className="inline-flex items-center text-[13px] underline underline-offset-4 max-lg:min-h-11">Tous les départs</Link>}>
          {d.departures.length ? (
            <ul className="@container -mx-4 -mt-3 -mb-4 divide-y divide-line">{d.departures.map((x) => <DepartureRow key={x.id} d={x} />)}</ul>
          ) : (
            <p className="text-sm text-muted-foreground">Aucun départ prévu.</p>
          )}
        </Panel>
      )}

      <Panel tour="pipeline" title="Pipeline par étape">
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Répartition des demandes par étape">
          {d.by_stage.map((s, i) => (
            <div
              key={s.value}
              style={{ width: `${(s.count / total) * 100}%` }}
              className={s.value === "gagne" ? "bg-money" : s.value === "perdu" ? "bg-destructive/60" : i >= 2 ? "bg-foreground" : "bg-foreground/20"}
              title={`${s.label} : ${s.count}`}
            />
          ))}
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-sm lg:grid-cols-6">
          {d.by_stage.map((s) => (
            <div key={s.value}>
              <dt className="text-xs text-muted-foreground">{s.label}</dt>
              <dd className="font-medium tabular-nums">{s.count}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  );
}
