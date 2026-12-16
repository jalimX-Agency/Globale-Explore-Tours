import { ArrowRight, History, Plus } from "lucide-react";
import { euros, followUpLabel, frDate, SOURCES, STAGES, STATE_LABEL, type ContactDetail, type HistoryEntry, type TravelRequest } from "@/lib/crm-types";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { Badge } from "@/components/admin/ui/badge";
import { Input } from "@/components/admin/ui/input";
import { Panel } from "@/components/admin/ds/panel";
import { Chip } from "@/components/admin/ds/chip";
import { Avatar } from "@/components/admin/ds/avatar";
import { Reach } from "@/components/admin/ds/reach";
import { CopyButton } from "@/components/admin/ds/copy-button";
import { SubmitButton } from "@/components/admin/ds/submit-button";
import { cn } from "@/lib/utils";
import { changeStage, createRequest, followUpIn, setFollowUp } from "@/app/admin/(crm)/crm/actions";
import { EditContact, EditRequest } from "./edit-forms";
import { Field, NotesField } from "./fields";

const PATH = STAGES.filter((s) => s.value !== "perdu");
const QUICK = [{ days: 1, label: "Demain" }, { days: 3, label: "+3 jours" }, { days: 7, label: "+1 semaine" }, { days: 30, label: "+1 mois" }];

/** Where the request stands on the way to "Gagné". */
function StageTrack({ stage }: { stage: string }) {
  const at = PATH.findIndex((s) => s.value === stage);
  return (
    <ol className="grid grid-cols-5 gap-1.5" aria-label="Avancement de la demande">
      {PATH.map((s, i) => (
        <li key={s.value} aria-current={i === at ? "step" : undefined}>
          <span aria-hidden className={cn("block h-1.5 rounded-full", i > at ? "bg-sunken" : stage === "gagne" ? "bg-money" : "bg-foreground")} />
          <span className={cn("mt-1.5 text-[11px] leading-tight", i === at ? "block font-semibold text-foreground" : "hidden text-muted-foreground sm:block")}>{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** A form that moves the request to one fixed stage: one click, no dropdown. */
function MoveButton({ contactId, requestId, stage, children, ...props }: { contactId: number; requestId: number; stage: string } & React.ComponentProps<typeof SubmitButton>) {
  return (
    <form action={changeStage.bind(null, contactId, requestId)}>
      <input type="hidden" name="stage" value={stage} />
      <SubmitButton {...props}>{children}</SubmitButton>
    </form>
  );
}

function RequestPanel({ contactId, r }: { contactId: number; r: TravelRequest }) {
  const open = !["gagne", "perdu"].includes(r.stage);
  const next = r.next_follow_up_at ? followUpLabel(r.next_follow_up_at) : null;
  const order = STAGES.map((s) => s.value as string);
  const forward = r.allowed_next.find((s) => s.value !== "perdu" && order.indexOf(s.value) > order.indexOf(r.stage));
  const others = r.allowed_next.filter((s) => s.value !== "perdu" && s !== forward);
  const canLose = r.allowed_next.some((s) => s.value === "perdu");
  const facts = [
    r.budget_cents ? ["Budget", euros(r.budget_cents)] : null,
    r.travelers_count ? ["Voyageurs", String(r.travelers_count)] : null,
    r.desired_start ? ["Dates", r.desired_end ? `${frDate(r.desired_start)} au ${frDate(r.desired_end)}` : frDate(r.desired_start)] : null,
  ].filter(Boolean) as string[][];

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-card">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="font-display text-xl leading-tight font-medium">{r.destination ?? "Destination à préciser"}</h2>
          {r.stage === "perdu" ? <Chip tone="problem">Perdu</Chip> : r.stage === "gagne" ? <Chip tone="money">Gagné</Chip> : <Chip tone="info">{r.stage_label}</Chip>}
        </div>

        {facts.length > 0 && (
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="eyebrow">{k}</dt>
                <dd className="mt-0.5 text-sm font-medium tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        )}

        {r.stage !== "perdu" && <StageTrack stage={r.stage} />}
        {r.lost_reason && <p className="text-sm text-muted-foreground">Motif de perte : {r.lost_reason}</p>}
        {r.notes && <p className="rounded-lg bg-sunken px-3 py-2 text-sm whitespace-pre-line">{r.notes}</p>}
        <div className="flex flex-wrap"><EditRequest contactId={contactId} r={r} /></div>
      </div>

      {open && (
        <div className={cn("space-y-2.5 border-t border-line p-4 sm:px-5", (!next || next.tone === "problem") && "bg-destructive/[0.05]")}>
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            Prochaine relance
            {next ? <Chip tone={next.tone}>{next.text}</Chip> : <Chip tone="problem">Non planifiée</Chip>}
            {r.next_follow_up_at && <span className="font-normal text-muted-foreground tabular-nums">{frDate(r.next_follow_up_at)}</span>}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK.map((q) => (
              <form key={q.days} action={followUpIn.bind(null, contactId, r.id, q.days)}>
                <SubmitButton variant="outline" size="sm">{q.label}</SubmitButton>
              </form>
            ))}
            <details>
              <summary className="inline-flex h-8 cursor-pointer list-none items-center rounded-md px-3 text-[11px] font-semibold tracking-[0.1em] uppercase hover:bg-sunken">Autre date</summary>
              <form action={setFollowUp.bind(null, contactId, r.id)} className="mt-2 flex flex-wrap items-center gap-2">
                <Input name="next_follow_up_at" type="datetime-local" aria-label="Date de la prochaine relance" className="w-56" required />
                <SubmitButton size="sm">Planifier</SubmitButton>
              </form>
            </details>
          </div>
        </div>
      )}

      {r.allowed_next.length > 0 && (
        <div className="flex flex-wrap items-start gap-2 border-t border-line p-4 sm:px-5">
          {forward && (
            <MoveButton contactId={contactId} requestId={r.id} stage={forward.value}>
              Passer à « {forward.label} »
              <ArrowRight className="size-3.5" aria-hidden />
            </MoveButton>
          )}
          {others.map((s) => (
            <MoveButton key={s.value} contactId={contactId} requestId={r.id} stage={s.value} variant="outline">
              {r.stage === "perdu" ? "Rouvrir la demande" : `Revenir à « ${s.label} »`}
            </MoveButton>
          ))}
          {canLose && (
            <details className="ml-auto">
              <summary className="inline-flex h-9 cursor-pointer list-none items-center rounded-md px-3 text-[11px] font-semibold tracking-[0.1em] text-destructive uppercase hover:bg-destructive/10">Marquer perdu</summary>
              <form action={changeStage.bind(null, contactId, r.id)} className="mt-2 flex flex-wrap items-center gap-2">
                <input type="hidden" name="stage" value="perdu" />
                <Input name="lost_reason" list="lost-reasons" placeholder="Pourquoi ?" aria-label="Motif de perte" required className="w-52" />
                <SubmitButton variant="destructive">Confirmer</SubmitButton>
              </form>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

const ACTIONS: Record<string, string> = {
  "contact.created": "Fiche créée",
  "contact.updated": "Coordonnées modifiées",
  "contact.archived": "Fiche archivée",
  "request.created": "Demande ajoutée",
  "request.updated": "Demande mise à jour",
  "request.stage": "Étape changée",
};

function Timeline({ entries }: { entries: HistoryEntry[] }) {
  return (
    <ol>
      {entries.map((h) => (
        <li key={h.id} className="relative flex gap-3 pb-4 last:pb-0">
          <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-foreground" />
          <div className="min-w-0 text-sm">
            <p className="font-medium">{ACTIONS[h.action] ?? h.action}{h.from && h.to ? ` : ${h.from} → ${h.to}` : ""}</p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {h.at ? new Date(h.at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Casablanca" }) : ""}{h.by ? ` · ${h.by}` : ""}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ContactRecord({ c, erreur }: { c: ContactDetail; erreur?: string }) {
  const name = [c.civility, c.first_name, c.last_name].filter(Boolean).join(" ");
  const source = SOURCES.find((s) => s.value === c.source)?.label ?? c.source;
  const details = [
    { label: "Email", value: c.email, copy: true },
    { label: "Téléphone", value: c.phone, copy: true },
    { label: "WhatsApp", value: c.whatsapp, copy: true },
    { label: "Pays", value: c.country },
    { label: "Nationalité", value: c.nationality },
    { label: "Source", value: source },
  ].filter((d) => d.value) as { label: string; value: string; copy?: boolean }[];

  return (
    <div className="space-y-5">
      <AdminBreadcrumb items={[{ label: "CRM", href: "/admin/crm" }, { label: "Prospects & clients", href: "/admin/crm/prospects" }, { label: name }]} />

      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-card p-4 sm:p-5">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={[c.first_name, c.last_name].filter(Boolean).join(" ")} className="size-14 bg-foreground text-base text-background" />
          <div className="min-w-0">
            <h1 className="font-display text-[28px] leading-none font-medium">{name}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <Badge variant={c.state === "client" ? "success" : c.state === "prospect" ? "default" : "secondary"}>{STATE_LABEL[c.state]}</Badge>
              <span>{[c.country, `langue ${c.language.toUpperCase()}`, c.created_at ? `ajouté le ${frDate(c.created_at)}` : null].filter(Boolean).join(" · ")}</span>
            </p>
          </div>
        </div>
        <Reach labels className="w-full [&>a]:flex-1 [&>a]:px-2 sm:w-auto sm:[&>a]:flex-none sm:[&>a]:px-4" name={name} phone={c.phone} whatsapp={c.whatsapp} email={c.email} />
      </header>

      {erreur && <div role="alert" className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{erreur}</div>}

      <datalist id="lost-reasons">
        <option value="Prix" /><option value="Dates impossibles" /><option value="Parti avec un concurrent" /><option value="Projet annulé" /><option value="Sans réponse" />
      </datalist>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {c.requests.length === 0 && (
            <p className="rounded-xl border border-dashed border-line-strong bg-card px-5 py-8 text-center text-sm text-muted-foreground">Aucune demande pour ce contact. Ajoutez la première ci-dessous.</p>
          )}
          {c.requests.map((r) => <RequestPanel key={r.id} contactId={c.id} r={r} />)}

          <details className="group rounded-xl border border-dashed border-line-strong bg-card" open={c.requests.length === 0}>
            <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3.5 text-sm font-medium">
              <Plus className="size-4 transition-transform group-open:rotate-45 motion-reduce:transition-none" aria-hidden />
              Nouvelle demande
            </summary>
            <form action={createRequest.bind(null, c.id)} className="grid gap-3 border-t border-line p-5 sm:grid-cols-2">
              <Field label="Destination" name="destination" />
              <Field label="Voyageurs" name="travelers_count" type="number" min={1} max={200} />
              <Field label="Budget (€)" name="budget" inputMode="decimal" />
              <Field label="Départ souhaité" name="desired_start" type="date" />
              <NotesField className="sm:col-span-2" />
              <div className="sm:col-span-2">
                <SubmitButton>Ajouter la demande</SubmitButton>
                <span className="ml-3 text-xs text-muted-foreground">Relance planifiée demain à 9 h.</span>
              </div>
            </form>
          </details>
        </div>

        <div className="space-y-4">
          <Panel title="Coordonnées">
            <dl className="divide-y divide-line text-sm">
              {details.map((d) => (
                <div key={d.label} className="flex items-center justify-between gap-3 py-1.5 first:pt-0">
                  <dt className="text-muted-foreground">{d.label}</dt>
                  <dd className="flex min-w-0 items-center gap-1 font-medium">
                    <span className="truncate" title={d.value}>{d.value}</span>
                    {d.copy && <CopyButton value={d.value} label={d.label} />}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 flex flex-wrap"><EditContact c={c} /></div>
          </Panel>

          <Panel title="Historique" action={<History className="size-4 text-muted-foreground" strokeWidth={1.5} aria-hidden />}>
            {c.history.length > 0 ? <Timeline entries={c.history} /> : <p className="text-sm text-muted-foreground">Rien pour l&apos;instant.</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
