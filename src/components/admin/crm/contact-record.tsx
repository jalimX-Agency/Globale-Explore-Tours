import { ArrowRight, ChevronDown, History, Plus } from "lucide-react";
import { CHANNELS, daysUntil, euros, followUpLabel, frDate, requestOrigin, SOURCES, STAGES, STATE_LABEL, type ContactDetail, type TravelRequest, type TripSummary } from "@/lib/crm-types";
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
import { changeStage, createRequest } from "@/app/admin/(crm)/crm/actions";
import { ComposeProvider, RecordDraftNote, WriteButton } from "./compose/compose";
import { ContactEditor } from "./contact-editor";
import { DestinationInput } from "./destination-input";
import { Label } from "./inline-editor";
import { RequestEditor } from "./request-editor";
import { Field, NotesField, Pills } from "./fields";
import { LogExchange } from "./log-exchange";
import { RecordQuoteButton } from "./quote/new-quote";
import { QuoteBlock } from "./quote/quote-block";
import { RecordActions } from "./record-actions";
import { Timeline } from "./timeline";
import { TripBlock, TripPanel } from "./trip/trip-block";

const isClosed = (r: TravelRequest) => r.stage === "gagne" || r.stage === "perdu";
const PATH = STAGES.filter((s) => s.value !== "perdu");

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

function RequestPanel({ contactId, r, trip, archived }: { contactId: number; r: TravelRequest; trip?: TripSummary; archived: boolean }) {
  const order = STAGES.map((s) => s.value as string);
  const next = r.allowed_next.find((s) => s.value !== "perdu" && order.indexOf(s.value) > order.indexOf(r.stage));
  const quotes = r.quotes ?? [];
  // Once there is a quote, sending it and accepting it move the request: a second button would skip the file.
  const forward = quotes.length > 0 && (next?.value === "devis_envoye" || next?.value === "gagne") ? undefined : next;
  const others = r.allowed_next.filter((s) => s.value !== "perdu" && s !== next);
  const canLose = r.allowed_next.some((s) => s.value === "perdu");

  const closed = r.stage === "gagne" || r.stage === "perdu";
  const follow = r.next_follow_up_at ? followUpLabel(r.next_follow_up_at) : null;
  const step = PATH.findIndex((s) => s.value === r.stage);
  const bad = "bg-[var(--color-status-danger-soft)] text-[var(--color-status-danger-text)]";
  const warn = "bg-[var(--color-status-warning-soft)] text-[var(--color-status-warning-text)]";
  // What is known, and for an open request what is still to ask on the next call.
  const facts: { key: string; label: string; value: string; tone?: string }[] = [
    { key: "budget", label: "Budget", value: r.budget_cents ? euros(r.budget_cents) : "" },
    { key: "voyageurs", label: "Voyageurs", value: r.travelers_count ? String(r.travelers_count) : "" },
    { key: "dates", label: "Dates", value: r.desired_start ? (r.desired_end ? `${frDate(r.desired_start)} au ${frDate(r.desired_end)}` : frDate(r.desired_start)) : "" },
  ].map((f) => (f.value || closed ? { ...f, value: f.value || "—" } : { ...f, value: "À demander", tone: warn }));
  if (!closed) facts.push(follow ? { key: "relance", label: "Relance", value: follow.text, tone: follow.tone === "problem" ? bad : follow.tone === "warn" ? warn : undefined } : { key: "relance", label: "Relance", value: "À planifier", tone: bad });

  return (
    <section className="overflow-clip rounded-xl border border-line bg-card">
      <div className="space-y-4 p-4 sm:p-5">
        <RequestEditor
          contactId={contactId}
          r={r}
          head={
            <>
              <h2 className="font-display text-xl leading-tight font-medium">{r.destination ?? "Destination à préciser"}</h2>
              <p className="mt-1 text-[13px] text-muted-foreground">{[step >= 0 && !closed && `Étape ${step + 1} sur ${PATH.length}`, requestOrigin(r)].filter(Boolean).join(" · ")}</p>
            </>
          }
          chip={r.stage === "perdu" ? <Chip tone="problem">Perdu</Chip> : r.stage === "gagne" ? <Chip tone="money">Gagné</Chip> : <Chip tone="info">{r.stage_label}</Chip>}
          view={
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {facts.map((f) => (
                  <div key={f.label} data-fact={f.key} className={cn("rounded-lg border border-line px-3 py-2", f.tone)}>
                    <dt className="eyebrow !text-inherit">{f.label}</dt>
                    <dd className="mt-0.5 text-sm font-medium tabular-nums">{f.value}</dd>
                  </div>
                ))}
              </dl>

              {r.notes && (
                <div data-fact="notes" className="rounded-lg bg-sunken px-3 py-2.5">
                  <p className="eyebrow">Message du client</p>
                  <p className="mt-1 text-sm whitespace-pre-line">{r.notes}</p>
                </div>
              )}
            </div>
          }
        />
        {r.lost_reason && <p className="text-sm text-muted-foreground">Motif de perte : {r.lost_reason}</p>}
        {r.stage !== "perdu" && <StageTrack stage={r.stage} />}
      </div>

      {(quotes.length > 0 || !closed) && <QuoteBlock requestId={r.id} quotes={quotes} open={!closed} lost={r.stage === "perdu"} hasTrip={!!trip}
        due={!!r.next_follow_up_at && daysUntil(r.next_follow_up_at) <= 0} last={r.last_message} canWrite={r.last_message !== undefined && !archived} />}
      {trip && <TripBlock trip={trip} />}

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

/** A finished request takes one line until it is opened. The day its quote is accepted, it stays open to show what comes next. */
function ClosedRequest({ contactId, r, trip, archived }: { contactId: number; r: TravelRequest; trip?: TripSummary; archived: boolean }) {
  const accepted = r.quotes?.[0]?.status === "accepte" ? r.quotes[0].closed_at : null;
  return (
    <details className="group rounded-xl border border-line bg-card" open={!!accepted && daysUntil(accepted) === 0}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <span className="min-w-0 truncate text-sm font-medium">{r.destination ?? "Destination à préciser"}</span>
        <span className="flex items-center gap-2">
          {r.stage === "perdu" ? <Chip tone="problem">Perdu</Chip> : <Chip tone="money">Gagné</Chip>}
          <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
        </span>
      </summary>
      <div className="border-t border-line p-2 sm:p-3"><RequestPanel contactId={contactId} r={r} trip={trip} archived={archived} /></div>
    </details>
  );
}

export function ContactRecord({ c, erreur, isAdmin }: { c: ContactDetail; erreur?: string; isAdmin: boolean }) {
  // The request to call back first is the one the call report is about.
  const urgent = c.requests
    .filter((r) => !["gagne", "perdu"].includes(r.stage))
    .sort((a, b) => (a.next_follow_up_at ? Date.parse(a.next_follow_up_at) : 0) - (b.next_follow_up_at ? Date.parse(b.next_follow_up_at) : 0))[0];
  const trips = c.requests.filter((r) => !isClosed(r)).map((r) => ({
    request_id: r.id,
    destination: r.destination,
    quote: r.quotes?.[0] ? { id: r.quotes[0].id, status: r.quotes[0].status } : null,
  }));
  const files = c.trip_files ?? [];
  const tripOf = (r: TravelRequest) => files.find((t) => t.travel_request_id === r.id);
  // Sold without a request here, or whose request is gone: they stand on their own.
  const alone = files.filter((t) => !c.requests.some((r) => tripOf(r) === t));
  const name = [c.civility, c.first_name, c.last_name].filter(Boolean).join(" ");
  const source = SOURCES.find((s) => s.value === c.source)?.label ?? c.source;
  const details = [
    { key: "email", label: "Email", value: c.email, copy: true },
    { key: "phone", label: "Téléphone", value: c.phone, copy: true },
    { key: "whatsapp", label: "WhatsApp", value: c.whatsapp, copy: true },
    { key: "address", label: "Adresse", value: c.address },
    { key: "country", label: "Pays", value: c.country },
    { key: "nationality", label: "Nationalité", value: c.nationality },
    { key: "source", label: "Source", value: source },
  ].filter((d) => d.value) as { key: string; label: string; value: string; copy?: boolean }[];

  return (
    <ComposeProvider contactId={c.id} name={[c.first_name, c.last_name].filter(Boolean).join(" ")} enabled={!c.archived}>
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
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full sm:justify-end">
          <Reach labels className="w-full [&>*]:flex-1 [&>*]:px-2 sm:w-auto sm:[&>*]:flex-none sm:[&>*]:px-4" name={name} phone={c.phone} whatsapp={c.whatsapp} email={c.email}
            write={!c.archived && <WriteButton template="libre" className="max-lg:min-h-11" />} />
          {!c.archived && <RecordQuoteButton client={{ id: c.id, name, reach: c.email ?? c.phone }} trips={trips} className="max-sm:w-full" />}
        </div>
      </header>

      {isAdmin && (
        <div className={cn("flex flex-wrap items-center justify-between gap-3", c.archived && "rounded-xl border border-line-strong bg-sunken px-4 py-3")}>
          <p className="text-sm font-medium">{c.archived ? "Fiche archivée : absente des listes et du pipeline." : ""}</p>
          <RecordActions id={c.id} name={name} archived={c.archived} />
        </div>
      )}

      {!c.archived && <RecordDraftNote className="rounded-xl border border-line bg-card px-4 py-2.5" />}

      {erreur && <div role="alert" className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{erreur}</div>}

      <datalist id="lost-reasons">
        <option value="Prix" /><option value="Dates impossibles" /><option value="Parti avec un concurrent" /><option value="Projet annulé" /><option value="Sans réponse" />
      </datalist>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {!c.archived && (
            <LogExchange
              contactId={c.id}
              request={urgent ? { id: urgent.id, destination: urgent.destination, follow: urgent.next_follow_up_at ? followUpLabel(urgent.next_follow_up_at) : null } : null}
            />
          )}
          {c.requests.length === 0 && files.length === 0 && (
            <p className="rounded-xl border border-dashed border-line-strong bg-card px-5 py-8 text-center text-sm text-muted-foreground">Aucun voyage en discussion. « Préparer un devis » demande la destination et ajoute le voyage ici ; sans devis, ajoutez sa demande ci-dessous.</p>
          )}
          {c.requests.filter((r) => !isClosed(r)).map((r) => <RequestPanel key={r.id} contactId={c.id} r={r} trip={tripOf(r)} archived={c.archived} />)}
          {alone.map((t) => <TripPanel key={t.id} trip={t} />)}
          {c.requests.filter(isClosed).map((r) => <ClosedRequest key={r.id} contactId={c.id} r={r} trip={tripOf(r)} archived={c.archived} />)}

          <details className="group rounded-xl border border-dashed border-line-strong bg-card" open={c.requests.length === 0 && files.length === 0}>
            <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3.5 text-sm font-medium">
              <Plus className="size-4 transition-transform group-open:rotate-45 motion-reduce:transition-none" aria-hidden />
              Nouvelle demande
            </summary>
            <form action={createRequest.bind(null, c.id)} className="grid gap-3 border-t border-line p-5 sm:grid-cols-2">
              <Label text="Destination"><DestinationInput name="destination" placeholder="Choisir ou écrire" /></Label>
              <Field label="Voyageurs" name="travelers_count" type="number" min={1} max={200} />
              <Field label="Budget (€)" name="budget" inputMode="decimal" />
              <Field label="Départ souhaité" name="desired_start" type="date" />
              <Pills legend="Demandé par" name="source" options={CHANNELS} defaultValue="telephone" className="sm:col-span-2" />
              <NotesField className="sm:col-span-2" />
              <div className="sm:col-span-2">
                <SubmitButton>Ajouter la demande</SubmitButton>
                <span className="ml-3 text-xs text-muted-foreground">Relance planifiée demain à 9 h.</span>
              </div>
            </form>
          </details>
        </div>

        <div className="space-y-4">
          <section className="overflow-clip rounded-xl border border-line bg-card p-4">
            <ContactEditor
              c={c}
              view={
                <dl className="divide-y divide-line text-sm">
                  {details.map((d) => (
                    <div key={d.label} data-fact={d.key} className="flex items-center justify-between gap-3 py-1.5 first:pt-0">
                      <dt className="text-muted-foreground">{d.label}</dt>
                      <dd className="flex min-w-0 items-center gap-1 font-medium">
                        <span className="truncate" title={d.value}>{d.value}</span>
                        {d.copy && <CopyButton value={d.value} label={d.label} />}
                      </dd>
                    </div>
                  ))}
                </dl>
              }
            />
          </section>

          <Panel title="Historique" action={<History className="size-4 text-muted-foreground" strokeWidth={1.5} aria-hidden />}>
            {c.history.length > 0 ? <Timeline entries={c.history} /> : <p className="text-sm text-muted-foreground">Rien pour l&apos;instant.</p>}
          </Panel>
        </div>
      </div>
    </div>
    </ComposeProvider>
  );
}
