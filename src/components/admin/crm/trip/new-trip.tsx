"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Plus } from "lucide-react";
import { CHANNELS, type QuoteClient } from "@/lib/crm-types";
import { createTrip } from "@/app/admin/(crm)/crm/dossiers/actions";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { fieldBase } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { DestinationInput } from "../destination-input";
import { Pills } from "../fields";
import { ClientStep, guess } from "../quote/new-quote";
import { cents } from "../quote/quote-lines";
import { Problem } from "../quote/quote-parts";
import { checkTrip, DateRows, EuroInput, refuse, Row, type TripFields } from "./dialogs";
import { FAILED } from "./use-trip";

type Person = Record<"first_name" | "last_name" | "email" | "phone", string>;
type Fields = TripFields & Person & { count: string; request: string };
type Errors = Partial<Record<keyof Fields, string>>;
type Duplicate = { id: number; name: string; archived: boolean };
type Step = { at: "client" } | { at: "known"; client: QuoteClient } | { at: "new" };

const NOTE = "rounded-lg bg-sunken px-3 py-2.5 text-sm";

/** Open requests this sale may close. One whose quote is with the client is accepted from their record instead. */
const sellable = (c: QuoteClient) => c.trips.filter((t) => t.quote?.status !== "envoye");

function fields(from = "", client?: QuoteClient): Fields {
  const g = guess(from);
  const open = client ? sellable(client) : [];
  const only = open.length === 1 ? open[0] : null;
  return {
    first_name: g.first_name, last_name: g.last_name, email: g.email, phone: g.phone,
    destination: only?.destination ?? "", departure_on: "", return_on: "", total: "", count: "2",
    // One open request is most likely the one that was sold; with several, the person says which.
    request: only ? String(only.request_id) : open.length ? "" : "none",
  };
}

function Steps({ pending, start, onCancel, known }: { pending: boolean; start: (work: () => Promise<void>) => void; onCancel: () => void; /** Opened from this client's record. */ known?: QuoteClient }) {
  const [step, setStep] = useState<Step>(known ? { at: "known", client: known } : { at: "client" });
  const [search, setSearch] = useState("");
  const [v, setV] = useState<Fields>(() => fields("", known));
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const form = useRef<HTMLFormElement>(null);

  function go(next: Step, from = "") {
    setErrors({});
    setError(null);
    setDuplicate(null);
    if (next.at !== "client") setV(fields(next.at === "new" ? from : "", next.at === "known" ? next.client : undefined));
    setStep(next);
  }

  function set(key: keyof Fields, value: string) {
    setV((p) => ({ ...p, [key]: value }));
    setErrors((p) => ({ ...p, [key]: undefined, ...(key === "phone" ? { email: undefined } : {}) }));
    if (key === "email" || key === "phone") { setDuplicate(null); setError(null); }
  }

  function pickRequest(value: string) {
    set("request", value);
    const picked = step.at === "known" ? step.client.trips.find((t) => String(t.request_id) === value) : null;
    if (picked?.destination && !v.destination.trim()) set("destination", picked.destination);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending || duplicate?.archived || step.at === "client") return;
    const people = Number(v.count);
    const found: Errors = {
      ...checkTrip(v),
      count: Number.isInteger(people) && people >= 1 && people <= 200 ? undefined : "De 1 à 200.",
      request: v.request ? undefined : "Dites quelle demande est vendue.",
    };
    if (step.at === "new") {
      if (!v.last_name.trim()) found.last_name = "Indiquez le nom.";
      if (!v.email.trim() && !v.phone.trim()) found.email = "Un email ou un téléphone.";
      else if (v.email.trim() && !/^\S+@\S+\.\S+$/.test(v.email.trim())) found.email = "Cette adresse n'est pas complète.";
    }
    if (refuse(form.current, found, setErrors)) return;
    const trip = { destination: v.destination.trim(), departure_on: v.departure_on, return_on: v.return_on, total_cents: cents(v.total)!, travelers_count: people };
    const source = String(new FormData(form.current!).get("source") ?? "");
    setError(null);
    start(async () => {
      try {
        const res = await createTrip(
          step.at === "known" ? { ...trip, contact_id: step.client.id, request_id: v.request === "none" ? null : Number(v.request) }
            : duplicate ? { ...trip, contact_id: duplicate.id }
              : { ...trip, source, first_name: v.first_name.trim(), last_name: v.last_name.trim(), email: v.email.trim(), phone: v.phone.trim() },
        );
        setError(res.error);
        setDuplicate(res.duplicate ?? null);
      } catch (err) {
        unstable_rethrow(err); // the new file opens with a redirect
        setError(FAILED);
      }
    });
  }

  if (step.at === "client") {
    return (
      <>
        <DialogTitle className="pr-10">Nouveau dossier</DialogTitle>
        <p className="text-sm text-muted-foreground">Pour un voyage déjà vendu sans devis ici. Sinon, faites un devis : son dossier se crée quand le client accepte.</p>
        <ClientStep
          initial={search}
          disabled={pending}
          onClient={(client, s) => { setSearch(s); go({ at: "known", client }); }}
          onNew={(s) => { setSearch(s); go({ at: "new" }, s); }}
        />
        <DialogFooter><Button variant="outline" onClick={onCancel}>Annuler</Button></DialogFooter>
      </>
    );
  }

  const text = (key: keyof Person, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <Row label={label} error={errors[key]}>
      {(a) => <Input {...a} value={v[key]} maxLength={key === "phone" ? 40 : 255} autoComplete="off" onChange={(e) => set(key, e.target.value)} {...props} />}
    </Row>
  );
  const client = step.at === "known" ? step.client : null;
  const open = client ? sellable(client) : [];
  const waiting = client?.trips.find((t) => t.quote?.status === "envoye");

  return (
    <form ref={form} noValidate onSubmit={submit} className="contents">
      <DialogTitle className="pr-10">{known ? "Vendu sans devis" : client ? "Quel voyage ?" : "Nouveau client"}</DialogTitle>
      {client ? (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-sunken px-3 py-2.5">
          <p className="min-w-0">
            <span className="block truncate font-medium">{client.name}</span>
            {client.reach && <span className="block truncate text-[13px] text-muted-foreground">{client.reach}</span>}
          </p>
          {!known && <Button variant="link" disabled={pending} onClick={() => go({ at: "client" })}>Changer</Button>}
        </div>
      ) : (
        <>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            {text("first_name", "Prénom", { autoFocus: !v.last_name })}
            {text("last_name", "Nom")}
            {text("email", "Email", { type: "email", autoFocus: !!v.last_name })}
            {text("phone", "Téléphone", { type: "tel" })}
          </div>
          <Pills legend="Contact par" name="source" options={CHANNELS} defaultValue="telephone" />
        </>
      )}
      {waiting && client && (
        <p className={NOTE}>
          Ce client a un devis envoyé{waiting.destination ? ` (${waiting.destination})` : ""}. S&apos;il l&apos;accepte, cliquez sur « Le client accepte » dans{" "}
          <Link href={`/admin/crm/prospects/${client.id}`} className="font-medium underline underline-offset-4">sa fiche</Link>{"\u00a0"}: le dossier se crée tout seul.
        </p>
      )}
      {open.length > 0 && (
        <Row label="Demande vendue" error={errors.request}>
          {(a) => (
            <select {...a} value={v.request} onChange={(e) => pickRequest(e.target.value)} className={cn(fieldBase, "h-9 max-lg:h-11 max-lg:text-base")}>
              {!v.request && <option value="">Choisir</option>}
              {open.map((t) => <option key={t.request_id} value={t.request_id}>{t.destination ?? "Destination à préciser"}</option>)}
              <option value="none">Aucune, c&apos;est un autre voyage</option>
            </select>
          )}
        </Row>
      )}
      <Row label="Voyage" error={errors.destination}>
        {(a) => <DestinationInput {...a} autoFocus={!!client && open.length === 0} value={v.destination} onValueChange={(d) => set("destination", d)} placeholder="Choisir ou écrire" />}
      </Row>
      <DateRows v={v} errors={errors} set={set} />
      <div className="grid grid-cols-2 items-start gap-3">
        <Row label="Voyageurs" error={errors.count}>
          {(a) => <Input {...a} type="number" inputMode="numeric" min={1} max={200} value={v.count} onChange={(e) => set("count", e.target.value)} />}
        </Row>
        <Row label="Prix total" error={errors.total}>{(a) => <EuroInput {...a} value={v.total} onChange={(e) => set("total", e.target.value)} />}</Row>
      </div>
      <Problem>{duplicate && error ? `${error.replace(/\.$/, "")} (${duplicate.name}).` : error}</Problem>
      <DialogFooter>
        {!known && <Button variant="ghost" className="sm:mr-auto" disabled={pending} onClick={() => go({ at: "client" })}>Retour</Button>}
        <Button variant="outline" className={cn(!known && "max-sm:hidden")} disabled={pending} onClick={onCancel}>Annuler</Button>
        {duplicate?.archived
          ? <Link href={`/admin/crm/prospects/${duplicate.id}`} className={cn(buttonVariants({ variant: "accent" }), "max-sm:h-11")}>Ouvrir la fiche archivée</Link>
          : <Button type="submit" variant="accent" disabled={pending}>{pending ? "Création…" : duplicate ? "Utiliser sa fiche" : "Créer le dossier"}</Button>}
      </DialogFooter>
    </form>
  );
}

/** "Nouveau dossier": a trip that was sold outside the CRM, for a known client or a new one. */
export function NewTripButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  const close = () => !pending && setOpen(false);
  return (
    <>
      <Button ref={button} variant="accent" className={cn("max-lg:h-11", className)} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Nouveau dossier
      </Button>
      <Dialog open={open} onOpenChange={(o) => !o && close()}>
        <DialogContent finalFocus={button} className={cn(phoneSheet, TOUCH, "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-lg")}>
          <Steps pending={pending} start={start} onCancel={close} />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** From a client's record: this trip was sold, and no quote was made here. */
export function SoldTripDialog({ client, open, onClose, opener }: { client: QuoteClient; open: boolean; onClose: () => void; opener: React.RefObject<HTMLElement | null> }) {
  const [pending, start] = useTransition();
  const close = () => !pending && onClose();
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent finalFocus={opener} className={cn(phoneSheet, TOUCH, "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-lg")}>
        <Steps pending={pending} start={start} onCancel={close} known={client} />
      </DialogContent>
    </Dialog>
  );
}
