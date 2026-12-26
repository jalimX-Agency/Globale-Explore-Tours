"use client";

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { Check, ChevronDown, Eye, Plus, Trash2 } from "lucide-react";
import type { TripTraveler } from "@/lib/crm-types";
import { passportMissing } from "@/lib/documents";
import { frDay, today } from "@/lib/quote";
import { count, travelerName } from "@/lib/trip";
import { addTraveler, revealPassport, saveTraveler, type TravelerField } from "@/app/admin/(crm)/crm/dossiers/actions";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";
import { Label } from "../inline-editor";
import { FAILED, type TripApi } from "./use-trip";

const DATES: TravelerField[] = ["birth_date", "passport_expires_on"];

export type TravelerDraft = Partial<Record<TravelerField, string | null>>;

function AutoField({ name, label, className, errors, onTyping, onLeaving, ...props }: {
  name: TravelerField;
  label: string;
  errors: Partial<Record<TravelerField, string>>;
  onTyping: (name: TravelerField, value: string) => void;
  onLeaving: (name: TravelerField, input: HTMLInputElement) => void;
} & Omit<React.ComponentProps<typeof Input>, "name">) {
  const id = useId();
  return (
    <Label text={label} className={className as string}>
      <Input
        name={name}
        autoComplete="off"
        maxLength={255}
        aria-invalid={!!errors[name]}
        aria-describedby={errors[name] ? id : undefined}
        onChange={(e) => onTyping(name, e.target.value)}
        onBlur={(e) => onLeaving(name, e.target as HTMLInputElement)}
        {...props}
      />
      {errors[name] && <span id={id} role="alert" className="text-[13px] text-destructive">{errors[name]}</span>}
    </Label>
  );
}

/** One traveler's form. There is no save button: each field is kept as soon as the person pauses or leaves it. */
export function TravelerForm({ api, traveler: t, drafts, onDraft, readOnly, panel, more, onNext, onDone, onRemove }: {
  api: TripApi;
  traveler: TripTraveler;
  /** What was typed and has not reached the CRM yet: a form closed and opened again must still show it. */
  drafts: TravelerDraft;
  onDraft: (field: TravelerField, value: string | null | undefined) => void;
  readOnly: boolean;
  /** Beside the copy of the passport: only what is written on it, in its order. */
  panel?: boolean;
  /** Another traveler still has to be completed. */
  more?: boolean;
  onNext?: () => void;
  onDone?: () => void;
  onRemove?: () => void;
}) {
  const { trip, apply, say } = api;
  const form = useRef<HTMLFormElement>(null);
  const timers = useRef<Partial<Record<TravelerField, ReturnType<typeof setTimeout>>>>({});
  const [saved] = useState<TravelerDraft>({
    first_name: t.first_name, last_name: t.last_name, birth_date: t.birth_date, nationality: t.nationality,
    passport_expires_on: t.passport_expires_on, special_needs: t.special_needs,
  });
  const [initial] = useState<TravelerDraft>({ ...saved, ...drafts });
  const kept = useRef({ ...saved });
  const alive = useRef(true);
  const [errors, setErrors] = useState<Partial<Record<TravelerField, string>>>({});
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  // Masked until someone asks: the CRM keeps a trace of who looked.
  const [number, setNumber] = useState<string | null>(drafts.passport_number ?? (t.passport_hint === null ? "" : null));
  const masked = number === null;
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  async function save(field: TravelerField, raw: string, leaving: boolean) {
    clearTimeout(timers.current[field]);
    const value = raw.trim() || null;
    if (value === (kept.current[field] ?? null)) return setErrors((e) => ({ ...e, [field]: undefined }));
    // While a year is being typed the browser already reports years like 0019.
    if (!leaving && value && DATES.includes(field) && !/^(19|20)\d\d-/.test(value)) return;
    const previous = kept.current[field] ?? null;
    kept.current[field] = value;
    onDraft(field, value);
    setState("saving");
    const res = await apply(() => saveTraveler(trip.id, t.id, field, value));
    if (res.trip) {
      if (kept.current[field] === value) onDraft(field, undefined);
      if (alive.current) { setErrors((e) => ({ ...e, [field]: undefined })); setState("saved"); }
      say("", res);
      return;
    }
    if (kept.current[field] === value) kept.current[field] = previous; // so that leaving the field tries again
    if (alive.current) { setErrors((e) => ({ ...e, [field]: res.error })); setState("idle"); }
    else toast.error(`${travelerName(t) || "Voyageur"} : ${res.error}`);
  }

  async function reveal() {
    setAsking(true);
    try {
      const res = await revealPassport(trip.id, t.id);
      if (res.error !== undefined) return void toast.error(res.error);
      kept.current.passport_number = res.number;
      flushSync(() => setNumber(res.number ?? ""));
      form.current?.querySelector<HTMLInputElement>("[name=passport_number]")?.focus();
    } catch {
      toast.error(FAILED);
    } finally {
      setAsking(false);
    }
  }

  function typing(name: TravelerField, value: string) {
    clearTimeout(timers.current[name]);
    timers.current[name] = setTimeout(() => save(name, value, false), 900);
  }

  function leaving(name: TravelerField, input: HTMLInputElement) {
    if (input.validity.badInput) return setErrors((p) => ({ ...p, [name]: "Cette date n'est pas complète." }));
    save(name, input.value, true);
  }

  const common = { disabled: readOnly, errors, onTyping: typing, onLeaving: leaving };

  return (
    <form
      ref={form}
      noValidate
      aria-label={`Informations de ${travelerName(t) || "ce voyageur"}`}
      // Enter keeps the field that is being typed in; it never leaves the traveler.
      onSubmit={(e) => { e.preventDefault(); const el = document.activeElement as HTMLInputElement; if (el?.name) save(el.name as TravelerField, el.value, true); }}
      className={cn("space-y-4", !panel && "border-t border-line bg-background p-4 sm:p-5")}
    >
      {!readOnly && (
        <p className="flex min-h-5 flex-wrap items-center justify-between gap-x-3 text-[13px] text-muted-foreground">
          {!panel && "Écrivez le nom comme sur le passeport. "}Tout s&apos;enregistre au fur et à mesure.
          <span role="status" className={cn("inline-flex items-center gap-1", state === "saved" && "text-foreground")}>
            {state === "saving" ? "Enregistrement…" : state === "saved" ? <><Check aria-hidden className="size-3.5 text-money" />Enregistré</> : ""}
          </span>
        </p>
      )}
      <div className={cn("grid grid-cols-2 items-start gap-x-3.5 gap-y-3", panel ? "[&>*]:col-span-1!" : "sm:grid-cols-6")}>
        <AutoField {...common} name="first_name" label="Prénom" className="sm:col-span-3" defaultValue={initial.first_name ?? ""} />
        <AutoField {...common} name="last_name" label="Nom" className="sm:col-span-3" defaultValue={initial.last_name ?? ""} />
        <AutoField {...common} name="birth_date" label="Date de naissance" className="max-sm:col-span-2 sm:col-span-2" defaultValue={initial.birth_date ?? ""} type="date" min="1900-01-01" max={today()} />
        <AutoField {...common} name="nationality" label="Nationalité" className="max-sm:col-span-2 sm:col-span-2" defaultValue={initial.nationality ?? ""} maxLength={100} />
        <AutoField {...common} name="passport_expires_on" label="Expiration du passeport" className="max-sm:col-span-2 sm:col-span-2" defaultValue={initial.passport_expires_on ?? ""} type="date" />
        <div className="col-span-2 sm:col-span-3">
          {masked ? (
            <div className="flex items-end gap-1.5">
              <Label text="Numéro de passeport" className="flex-1">
                <Input readOnly value={`•••••${t.passport_hint ?? ""}`} className="bg-sunken tabular-nums" />
              </Label>
              {!readOnly && (
                <Button variant="outline" disabled={asking} onClick={reveal}>
                  <Eye aria-hidden />
                  {asking ? "…" : "Afficher"}
                </Button>
              )}
            </div>
          ) : <AutoField {...common} name="passport_number" label="Numéro de passeport" defaultValue={number ?? ""} maxLength={30} placeholder="Facultatif pour confirmer" spellCheck={false} />}
        </div>
        {!panel && <AutoField {...common} name="special_needs" label="Besoins particuliers" className="col-span-2 sm:col-span-3" defaultValue={initial.special_needs ?? ""} maxLength={1000} placeholder="Allergie, mobilité, régime" />}
      </div>
      {t.passport_short && trip.status !== "termine" && (
        <p className="rounded-lg bg-[var(--color-status-warning-soft)] px-3 py-2 text-[13px] font-medium text-[var(--color-status-warning-text)]">
          Ce passeport expire moins de 6 mois après le retour ({frDay(trip.return_on!)}). Beaucoup de pays le refusent : prévenez le client.
        </p>
      )}
      {!panel && <div className="flex flex-wrap items-center justify-between gap-2 max-sm:flex-col-reverse max-sm:*:w-full">
        {onRemove ? (
          <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={onRemove}>
            <Trash2 aria-hidden />
            Retirer ce voyageur
          </Button>
        ) : <span />}
        <Button onClick={more ? onNext : onDone}>{more ? "Voyageur suivant" : readOnly ? "Fermer" : "Terminé"}</Button>
      </div>}
    </form>
  );
}

function summary(t: TripTraveler, over: boolean, received: boolean) {
  if (!t.complete) return <span className={cn(!over && "font-semibold text-[var(--color-status-warning-text)]")}>À compléter</span>;
  if (over) return null;
  if (t.passport_short) return <span className="font-semibold text-[var(--color-status-warning-text)]">Passeport trop court</span>;
  return t.passport_expires_on ? "Complet" : received ? "Passeport à recopier" : "Passeport à venir";
}

export function Travelers({ api, version, open, onOpen, onAsk, onRemove }: {
  api: TripApi;
  /** Changes when a record was filled in somewhere else on the page. */
  version: number;
  /** The traveler whose form is unfolded, held by the page: "Compléter" opens it too. */
  open: number | null;
  onOpen: (id: number | null) => void;
  /** Missing when this client cannot be written to. */
  onAsk?: () => void;
  onRemove: (t: TripTraveler) => void;
}) {
  const { trip, apply, say } = api;
  const list = useRef<HTMLUListElement>(null);
  const shown = useRef(open);
  const [adding, setAdding] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, TravelerDraft>>({});
  const cancelled = trip.status === "annule";
  const over = cancelled || trip.status === "termine";
  const passports = trip.travelers.filter((t) => t.passport_expires_on).length;
  const lacking = trip.travelers.some((t) => !t.complete || t.passport_short || passportMissing(t, trip.documents ?? []));

  // Opening a traveler brings the form into view and starts in the first field left to fill.
  useEffect(() => {
    if (shown.current === open) return;
    const left = shown.current;
    shown.current = open;
    const row = list.current?.querySelector<HTMLElement>(`[data-traveler="${open ?? left}"]`);
    if (!row) return;
    if (open === null) return row.querySelector("button")?.focus();
    const inputs = [...row.querySelectorAll<HTMLInputElement>("input:not([readonly]):not(:disabled)")];
    const target = inputs.find((i) => !i.value && ["first_name", "last_name", "birth_date"].includes(i.name)) ?? inputs[0];
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    row.scrollIntoView({ block: row.offsetHeight > window.innerHeight - 160 ? "start" : "nearest", behavior });
    target?.focus({ preventScroll: true });
  }, [open]);

  function next(from: number) {
    const at = trip.travelers.findIndex((t) => t.id === from);
    const round = [...trip.travelers.slice(at + 1), ...trip.travelers.slice(0, at)];
    onOpen(round.find((t) => !t.complete)?.id ?? null);
  }

  async function add() {
    setAdding(true);
    const res = await apply(() => addTraveler(trip.id));
    setAdding(false);
    if (!res.trip) return void toast.error(res.error);
    say("Voyageur ajouté. Le prix n'a pas changé.", res);
    onOpen(res.trip.travelers.at(-1)!.id);
  }

  return (
    <section aria-labelledby="voyageurs" className="overflow-clip rounded-xl border border-line bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
        <div>
          <h2 id="voyageurs" tabIndex={-1} className="font-display text-[17px] leading-tight font-medium outline-none">Voyageurs</h2>
          <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">{trip.travelers_done} sur {count(trip.travelers_count, "complet")}{!over && ` · ${count(passports, "passeport")} sur ${trip.travelers_count}`}</p>
        </div>
        {!over && lacking && onAsk && <Button variant="outline" onClick={onAsk}>Demander au client</Button>}
      </div>
      <ul ref={list}>
        {trip.travelers.map((t, i) => {
          const isOpen = open === t.id;
          return (
            <li key={t.id} data-traveler={t.id} className="scroll-mt-20 border-t border-line lg:scroll-mt-4">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => onOpen(isOpen ? null : t.id)}
                className="grid min-h-14 w-full cursor-pointer grid-cols-[1.75rem_minmax(0,1fr)_auto_1rem] items-center gap-3 px-4 py-2.5 text-left outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-inset sm:px-5"
              >
                <span className={cn("grid size-7 place-items-center rounded-full text-xs font-semibold", t.complete ? "bg-[var(--color-status-success-soft)] text-[var(--color-status-success-text)]" : "bg-sunken")}>
                  {t.complete ? <Check aria-hidden className="size-4" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{travelerName(t) || `Voyageur ${i + 1}`}</span>
                  <span className="block truncate text-[13px] text-muted-foreground tabular-nums">
                    {t.birth_date ? `Né(e) le ${frDay(t.birth_date)}` : "Date de naissance manquante"}{t.special_needs ? ` · ${t.special_needs}` : ""}
                  </span>
                </span>
                <span className="text-right text-[13px] text-muted-foreground max-sm:max-w-24">{summary(t, over, !passportMissing(t, trip.documents ?? []))}</span>
                <ChevronDown aria-hidden className={cn("size-4 text-muted-foreground transition-transform motion-reduce:transition-none", isOpen && "rotate-180")} />
              </button>
              {isOpen && (
                <TravelerForm
                  key={version}
                  api={api}
                  traveler={t}
                  drafts={drafts[t.id] ?? {}}
                  onDraft={(field, value) => setDrafts((all) => {
                    const mine = { ...all[t.id], [field]: value };
                    if (value === undefined) delete mine[field];
                    return { ...all, [t.id]: mine };
                  })}
                  readOnly={cancelled}
                  more={!over && trip.travelers.some((o) => o.id !== t.id && !o.complete)}
                  onNext={() => next(t.id)}
                  onDone={() => onOpen(null)}
                  onRemove={over || trip.travelers.length < 2 ? undefined : () => onRemove(t)}
                />
              )}
            </li>
          );
        })}
      </ul>
      {!over && (
        <div className="border-t border-line px-2 py-1.5">
          <Button variant="ghost" disabled={adding} onClick={add}>
            <Plus aria-hidden />
            {adding ? "Ajout…" : "Ajouter un voyageur"}
          </Button>
        </div>
      )}
    </section>
  );
}

