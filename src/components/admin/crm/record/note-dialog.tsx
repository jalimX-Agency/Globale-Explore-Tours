"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { inDays, type TravelRequest } from "@/lib/crm-types";
import { keep, recall } from "@/lib/session-store";
import { logExchange, setFollowUp } from "@/app/admin/(crm)/crm/actions";
import { fieldBase } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { cn } from "@/lib/utils";
import { Label } from "../inline-editor";
import { Choice, FormDialog, type DialogProps } from "./form-dialog";
import { longDay, nameOf } from "./steps";

const OUTCOMES = [
  { value: "abouti", label: "Appel abouti" },
  { value: "sans_reponse", label: "Pas de réponse" },
  { value: "message", label: "Message envoyé" },
  { value: "note", label: "Juste une note" },
] as const;
export type Outcome = (typeof OUTCOMES)[number]["value"];

const WHEN = [
  { value: "1", label: "Demain" },
  { value: "3", label: "Dans 3 jours" },
  { value: "7", label: "Dans 1 semaine" },
  { value: "30", label: "Dans 1 mois" },
  { value: "date", label: "Autre date" },
] as const;
const SAME = { value: "none", label: "Ne pas changer" } as const;
type When = (typeof WHEN)[number]["value"] | "none";

type Note = { outcome: Outcome | ""; request: number | null; body: string; when: When; date: string };

export const noteKey = (contactId: number) => `note:${contactId}|`;

function kept(contactId: number): Note | null {
  try {
    return JSON.parse(recall(noteKey(contactId)) ?? "null") as Note | null;
  } catch {
    return null;
  }
}

/** Someone who did not answer is called again tomorrow; a note alone changes nothing. */
const usual = (o: Outcome | ""): When => (o === "sans_reponse" ? "1" : o === "note" ? "none" : "3");

const hintOf = (v: Pick<Note, "when" | "date">) =>
  v.when === "none" ? "La date de rappel reste la même."
    : v.when === "date" ? (v.date ? `Rappel ${longDay(v.date.slice(0, 10))} à ${v.date.slice(11).replace(":", " h ").replace(/ h 00$/, " h")}.` : "Choisissez le jour et l'heure.")
      : `Rappel ${longDay(inDays(Number(v.when)).slice(0, 10))} à 9 h.`;

function Reminder({ v, set, missing, keepable }: { v: Note; set: (v: Partial<Note>) => void; missing: boolean; keepable: boolean }) {
  return (
    <div className="space-y-2">
      <Choice legend={keepable ? "Me le rappeler" : "Prochain rappel"} name="when" options={keepable ? [...WHEN, SAME] : WHEN} value={v.when} onChange={(when) => set({ when })} hint={hintOf(v)} />
      {v.when === "date" && (
        <Input type="datetime-local" value={v.date} min={inDays(0).replace(" 09:00", "T00:00")} onChange={(e) => set({ date: e.target.value })} aria-label="Date du rappel" aria-invalid={missing && !v.date} className="w-60" />
      )}
    </div>
  );
}

/** "Que s'est-il passé ?": what was said and when to come back, saved together. Closed half way, it is kept. */
export function NoteDialog({ contactId, requests, outcome, request, onSaved, onClose, ...props }: DialogProps & {
  contactId: number;
  /** Open requests, the most urgent first. */
  requests: TravelRequest[];
  outcome?: Outcome;
  request?: number;
  onSaved: () => void;
}) {
  const [v, setV] = useState<Note>(() => {
    const old = kept(contactId);
    const about = [request, old?.request, requests[0]?.id].find((id) => requests.some((r) => r.id === id)) ?? null;
    const first = outcome ?? old?.outcome ?? "";
    return { body: "", date: "", ...old, outcome: first, request: about, when: old && !outcome ? old.when : usual(first) };
  });
  const [missing, setMissing] = useState(false);
  const chosen = useRef(false); // the person picked a date themselves: the result no longer changes it
  const set = (x: Partial<Note>) => { setMissing(false); setV((p) => ({ ...p, ...x })); };
  const open = requests.length > 0;

  function close() {
    const worth = v.body.trim() !== "" || (v.outcome !== "" && v.outcome !== outcome);
    keep(noteKey(contactId), worth ? JSON.stringify(v) : null);
    if (worth) toast("Note gardée en brouillon.");
    onClose();
  }

  return (
    <FormDialog
      {...props}
      onClose={close}
      title="Que s'est-il passé ?"
      submit="Enregistrer"
      dirty={false}
      check={() => {
        const ok = (v.outcome !== "" || v.body.trim() !== "") && !(open && v.when === "date" && !v.date);
        setMissing(!ok);
        return ok;
      }}
      save={() => {
        const f = new FormData();
        f.set("outcome", v.outcome || "note");
        f.set("body", v.body);
        f.set("follow_up", open ? v.when : "none");
        f.set("follow_up_date", v.date);
        return logExchange(contactId, v.request, {}, f);
      }}
      onSaved={() => {
        keep(noteKey(contactId), null);
        toast.success(open && v.when !== "none" ? `Enregistré. ${hintOf(v)}` : "Enregistré.");
        onSaved();
      }}
    >
      <Choice
        legend="Résultat"
        name="outcome"
        options={OUTCOMES}
        value={v.outcome}
        onChange={(o) => set({ outcome: o, ...(chosen.current ? {} : { when: usual(o) }) })}
        invalid={missing && !v.outcome && !v.body.trim() ? "Choisissez ce qui s'est passé." : undefined}
      />
      {requests.length > 1 && (
        <Label text="Voyage concerné">
          <select value={v.request ?? ""} onChange={(e) => set({ request: Number(e.target.value) })} className={cn(fieldBase, "h-9 max-lg:h-11 max-lg:text-base")}>
            {requests.map((r) => <option key={r.id} value={r.id}>{nameOf(r)}</option>)}
          </select>
        </Label>
      )}
      <Label text={v.outcome === "note" ? "Note" : "Ce qui a été dit"}>
        <Textarea rows={3} maxLength={2000} value={v.body} onChange={(e) => set({ body: e.target.value })} placeholder={v.outcome === "note" ? "" : "Facultatif"} />
      </Label>
      {open && <Reminder v={v} set={(x) => { chosen.current = true; set(x); }} missing={missing} keepable />}
    </FormDialog>
  );
}

/** Only the date of the next call. */
export function RemindDialog({ request, onClose, ...props }: DialogProps & { request: TravelRequest }) {
  const [v, setV] = useState<Note>({ outcome: "", request: request.id, body: "", when: "1", date: "" });
  const [missing, setMissing] = useState(false);
  return (
    <FormDialog
      {...props}
      onClose={onClose}
      title="Quand rappeler ?"
      submit="Enregistrer"
      dirty={false}
      check={() => { const ok = v.when !== "date" || !!v.date; setMissing(!ok); return ok; }}
      save={() => setFollowUp(request.id, v.when === "date" ? v.date : Number(v.when))}
      onSaved={() => { toast.success(hintOf(v)); onClose(); }}
    >
      <p className="-mt-1 text-sm text-muted-foreground">{nameOf(request)}</p>
      <Reminder v={v} set={(x) => { setMissing(false); setV((p) => ({ ...p, ...x })); }} missing={missing} keepable={false} />
    </FormDialog>
  );
}
