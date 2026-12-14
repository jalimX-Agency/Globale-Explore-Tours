import Link from "next/link";
import { AlertTriangle, CalendarClock, CheckCircle2, Users, Wallet } from "lucide-react";
import { crmFetch } from "@/lib/crm";
import { euros, frDate, type CrmTask, type Dashboard } from "@/lib/crm-types";
import { PageHeader } from "@/components/admin/page-header";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Kpi } from "@/components/admin/ds/kpi";
import { Panel } from "@/components/admin/ds/panel";
import { Chip } from "@/components/admin/ds/chip";
import { Input } from "@/components/admin/ui/input";
import { addTask, completeTask } from "./actions";

export default async function CrmHomePage() {
  const [d, tasks] = await Promise.all([crmFetch<Dashboard>("/dashboard"), crmFetch<CrmTask[]>("/tasks")]);
  const total = d.by_stage.reduce((n, s) => n + s.count, 0) || 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vue d'ensemble"
        description="Votre activité commerciale du jour"
        action={
          <Link href="/admin/crm/prospects/new" className={buttonVariants({ variant: "accent" })}>
            Nouveau prospect
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi label="Prospects actifs" value={d.active_prospects} icon={Users} />
        <Kpi
          label="Sans relance"
          value={d.missing_follow_up}
          icon={AlertTriangle}
          tone={d.missing_follow_up > 0 ? "problem" : "neutral"}
          hint={d.missing_follow_up > 0 ? "à planifier" : "tout est planifié"}
        />
        <Kpi label="Clients" value={d.clients} icon={CheckCircle2} />
        <Kpi label="Tâches à faire" value={d.tasks_todo} icon={CalendarClock} />
        {d.revenue_cents !== undefined ? (
          <Kpi label="CA confirmé" value={euros(d.revenue_cents)} icon={Wallet} tone="money" />
        ) : (
          <Kpi label="Ma commission" value={euros(d.my_commission_cents ?? 0)} icon={Wallet} tone="money" />
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="À faire aujourd'hui">
          <ul className="divide-y divide-border">
            {tasks.length === 0 && <li className="py-2 text-sm text-muted-foreground">Rien à faire pour le moment.</li>}
            {tasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2.5 py-2 text-sm">
                <form action={completeTask.bind(null, t.id)}>
                  <button type="submit" aria-label={`Terminer : ${t.title}`} className="size-4 shrink-0 rounded-[5px] border border-foreground/35 hover:border-foreground hover:bg-muted" />
                </form>
                <span className="flex-1">{t.title}</span>
                {t.overdue_days > 0 ? (
                  <Chip tone="problem">En retard · {t.overdue_days} j</Chip>
                ) : (
                  <Chip>{frDate(t.due_at)}</Chip>
                )}
              </li>
            ))}
          </ul>
          <form action={addTask} className="flex gap-2 border-t border-border pt-3">
            <Input name="title" placeholder="Nouvelle tâche…" aria-label="Titre de la tâche" required />
            <Input name="due_at" type="date" aria-label="Échéance" className="w-40" />
            <Button type="submit" variant="outline">Ajouter</Button>
          </form>
        </Panel>

        <Panel title="Prochaines relances">
          <ul className="divide-y divide-border">
            {d.upcoming_follow_ups.length === 0 && <li className="py-2 text-sm text-muted-foreground">Aucune relance planifiée.</li>}
            {d.upcoming_follow_ups.map((r) => (
              <li key={r.id} className="flex items-center gap-2.5 py-2 text-sm">
                <Link href={`/admin/crm/prospects/${r.contact_id}`} className="flex-1 font-medium hover:underline">{r.contact_name}</Link>
                <span className="text-xs text-muted-foreground">{r.stage_label}</span>
                <Chip tone={r.overdue ? "problem" : "neutral"}>
                  {r.overdue ? "En retard · " : ""}{frDate(r.next_follow_up_at)}
                </Chip>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Pipeline par étape">
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Répartition des demandes par étape">
          {d.by_stage.map((s, i) => (
            <div
              key={s.value}
              style={{ width: `${(s.count / total) * 100}%` }}
              className={i === d.by_stage.length - 1 ? "bg-money" : i >= 2 ? "bg-foreground" : "bg-foreground/20"}
              title={`${s.label} : ${s.count}`}
            />
          ))}
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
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
