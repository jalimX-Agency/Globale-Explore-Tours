import Link from "next/link";
import { AlertTriangle, CalendarClock, CheckCircle2, Users, Wallet } from "lucide-react";
import { crmFetch } from "@/lib/crm";
import { euros, frDate, type CrmTask, type Dashboard } from "@/lib/crm-types";
import { PageHeader } from "@/components/admin/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { addTask, completeTask } from "./actions";

function Kpi({ label, value, icon: Icon, tone = "" }: { label: string; value: string | number; icon: typeof Users; tone?: string }) {
  return (
    <Card className="flex-row items-center gap-3 p-4">
      <span className={`flex size-10 items-center justify-center rounded-lg bg-muted ${tone}`}>
        <Icon className="size-5" aria-hidden />
      </span>
      <div>
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
        <div className="text-xs text-muted-foreground">{label}</div>
      </div>
    </Card>
  );
}

export default async function CrmHomePage() {
  const [d, tasks] = await Promise.all([crmFetch<Dashboard>("/dashboard"), crmFetch<CrmTask[]>("/tasks")]);
  const total = d.by_stage.reduce((n, s) => n + s.count, 0) || 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vue d'ensemble"
        description="Votre activité commerciale du jour"
        action={
          <Link href="/admin/crm/prospects/new" className={buttonVariants()}>
            Nouveau prospect
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Prospects actifs" value={d.active_prospects} icon={Users} />
        <Kpi label="Clients" value={d.clients} icon={CheckCircle2} />
        <Kpi label="Tâches à faire" value={d.tasks_todo} icon={CalendarClock} />
        {d.revenue_cents !== undefined ? (
          <Kpi label="Chiffre d'affaires confirmé" value={euros(d.revenue_cents)} icon={Wallet} />
        ) : (
          <Kpi label="Ma commission" value={euros(d.my_commission_cents ?? 0)} icon={Wallet} />
        )}
      </div>

      {d.missing_follow_up > 0 && (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="size-4" aria-hidden />
          <strong>{d.missing_follow_up}</strong> prospect{d.missing_follow_up > 1 ? "s" : ""} actif{d.missing_follow_up > 1 ? "s" : ""} sans relance planifiée.
          <Link href="/admin/crm/prospects" className="ml-auto underline">Voir</Link>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">À faire aujourd&apos;hui</h2>
          <ul className="space-y-1.5">
            {tasks.length === 0 && <li className="text-sm text-muted-foreground">Rien à faire pour le moment.</li>}
            {tasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-sm">
                <form action={completeTask.bind(null, t.id)}>
                  <button type="submit" aria-label={`Terminer : ${t.title}`} className="size-4 rounded border border-foreground/40 hover:bg-muted" />
                </form>
                <span className="flex-1">{t.title}</span>
                {t.overdue_days > 0 ? (
                  <span className="text-xs font-medium text-red-700">En retard · {t.overdue_days} j</span>
                ) : (
                  <span className="text-xs text-muted-foreground">{frDate(t.due_at)}</span>
                )}
              </li>
            ))}
          </ul>
          <form action={addTask} className="flex gap-2 pt-1">
            <Input name="title" placeholder="Nouvelle tâche…" aria-label="Titre de la tâche" required />
            <Input name="due_at" type="date" aria-label="Échéance" className="w-40" />
            <Button type="submit" variant="outline">Ajouter</Button>
          </form>
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">Prochaines relances</h2>
          <ul className="space-y-1.5">
            {d.upcoming_follow_ups.length === 0 && <li className="text-sm text-muted-foreground">Aucune relance planifiée.</li>}
            {d.upcoming_follow_ups.map((r) => (
              <li key={r.id} className="flex items-center gap-2 text-sm">
                <Link href={`/admin/crm/prospects/${r.contact_id}`} className="flex-1 font-medium hover:underline">{r.contact_name}</Link>
                <span className="text-xs text-muted-foreground">{r.stage_label}</span>
                <span className={`text-xs ${r.overdue ? "font-medium text-red-700" : "text-muted-foreground"}`}>
                  {r.overdue ? "En retard · " : ""}{frDate(r.next_follow_up_at)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">Activité commerciale par étape</h2>
        <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label="Répartition des demandes par étape">
          {d.by_stage.map((s, i) => (
            <div key={s.value} style={{ width: `${(s.count / total) * 100}%`, opacity: 1 - i * 0.14 }} className="bg-red-600" title={`${s.label} : ${s.count}`} />
          ))}
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
          {d.by_stage.map((s) => (
            <div key={s.value}>
              <dt className="text-xs text-muted-foreground">{s.label}</dt>
              <dd className="font-semibold tabular-nums">{s.count}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
