import { notFound } from "next/navigation";
import { crmFetch, CrmApiError } from "@/lib/crm";
import { euros, frDate, type ContactDetail } from "@/lib/crm-types";
import { PageHeader } from "@/components/admin/page-header";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { Button } from "@/components/admin/ui/button";
import { Card } from "@/components/admin/ui/card";
import { Input } from "@/components/admin/ui/input";
import { Badge } from "@/components/admin/ui/badge";
import { changeStage, createRequest, setFollowUp } from "../../actions";

export default async function ProspectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  const { id } = await params;
  const { erreur } = await searchParams;
  if (!/^\d+$/.test(id)) notFound();

  let c: ContactDetail;
  try {
    c = await crmFetch<ContactDetail>(`/contacts/${id}`);
  } catch (e) {
    // 403 (fiche d'un autre apporteur) et 404 se présentent de la même façon : on ne révèle pas l'existence.
    if (e instanceof CrmApiError && (e.status === 403 || e.status === 404)) notFound();
    throw e;
  }
  const name = [c.civility, c.first_name, c.last_name].filter(Boolean).join(" ");

  return (
    <div className="space-y-6">
      <AdminBreadcrumb items={[{ label: "CRM", href: "/admin/crm" }, { label: "Prospects & clients", href: "/admin/crm/prospects" }, { label: name }]} />
      <PageHeader title={name} description={`${c.state === "client" ? "Client" : c.state === "prospect" ? "Prospect" : "Contact"} · langue ${c.language.toUpperCase()}`} />

      {erreur && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{erreur}</div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="space-y-2 p-5 lg:col-span-1">
          <h2 className="font-semibold">Coordonnées</h2>
          <dl className="space-y-1.5 text-sm">
            {[
              ["Email", c.email],
              ["Téléphone", c.phone],
              ["WhatsApp", c.whatsapp],
              ["Pays", c.country],
              ["Nationalité", c.nationality],
              ["Source", c.source],
            ].map(([k, v]) => (
              <div key={k as string} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="text-right font-medium">{v || "—"}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <div className="space-y-4 lg:col-span-2">
          {c.requests.length === 0 && <Card className="p-5 text-sm text-muted-foreground">Aucune demande pour ce contact.</Card>}
          {c.requests.map((r) => (
            <Card key={r.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{r.destination ?? "Demande de voyage"}</h3>
                <Badge>{r.stage_label}</Badge>
                {r.budget_cents ? <span className="text-xs text-muted-foreground">Budget {euros(r.budget_cents)}</span> : null}
                {r.travelers_count ? <span className="text-xs text-muted-foreground">{r.travelers_count} voyageur(s)</span> : null}
              </div>
              {r.lost_reason && <p className="text-sm text-muted-foreground">Motif de perte : {r.lost_reason}</p>}

              {r.allowed_next.length > 0 && (
                <form action={changeStage.bind(null, c.id, r.id)} className="flex flex-wrap items-center gap-2">
                  <select name="stage" aria-label="Nouvelle étape" className="h-8 rounded-lg border border-input bg-background px-2 text-sm">
                    {r.allowed_next.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                  <Input name="lost_reason" placeholder="Motif (si Perdu)" aria-label="Motif de perte" className="w-48" />
                  <Button type="submit" variant="outline">Changer l&apos;étape</Button>
                </form>
              )}

              {!["gagne", "perdu"].includes(r.stage) && (
                <form action={setFollowUp.bind(null, c.id, r.id)} className="flex flex-wrap items-center gap-2 text-sm">
                  <label htmlFor={`fu-${r.id}`} className="text-muted-foreground">Prochaine relance : {frDate(r.next_follow_up_at)}</label>
                  <Input id={`fu-${r.id}`} name="next_follow_up_at" type="datetime-local" className="w-56" required />
                  <Button type="submit" variant="outline">Planifier</Button>
                </form>
              )}
            </Card>
          ))}

          <Card className="p-5">
            <form action={createRequest.bind(null, c.id)} className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <label htmlFor="destination" className="text-xs text-muted-foreground">Nouvelle demande — destination</label>
                <Input id="destination" name="destination" className="w-56" />
              </div>
              <div className="space-y-1">
                <label htmlFor="tc" className="text-xs text-muted-foreground">Voyageurs</label>
                <Input id="tc" name="travelers_count" type="number" min={1} className="w-24" />
              </div>
              <Button type="submit">Ajouter une demande</Button>
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
}
