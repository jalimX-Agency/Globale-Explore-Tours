"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Minus, Plus } from "lucide-react";
import { CHANNELS, STAGES, type Preferences, type TravelRequest } from "@/lib/crm-types";
import { createRequest, updateRequest } from "@/app/admin/(crm)/crm/actions";
import { Button } from "@/components/admin/ui/button";
import { fieldBase } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { cn } from "@/lib/utils";
import { DestinationInput } from "../destination-input";
import { Label } from "../inline-editor";
import { Choice, FormDialog, type DialogProps } from "./form-dialog";
import { perPerson } from "./preferences";

type Values = { destination: string; travelers: string; budget: string; start: string; end: string; notes: string; stage: string; source: string };

const amount = (text: string) => Number(text.replace(/\s/g, "").replace(",", "."));

/** "3500,5" -> "3 500,5": shows how the amount was understood. Unreadable input is left as typed. */
function tidy(text: string): string {
  const n = amount(text);
  return text.trim() && Number.isFinite(n) ? n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/\s/g, " ") : text.trim();
}

/** A new trip starts from the first place the person dreams of, and from how many they usually are. */
const initial = (r?: TravelRequest, p?: Preferences | null): Values => ({
  destination: r ? (r.destination ?? "") : (p?.destinations?.split(/[,;\n]/)[0].trim() ?? ""),
  travelers: r ? (r.travelers_count ? String(r.travelers_count) : "") : p?.travelers_count ? String(p.travelers_count) : "",
  budget: r?.budget_cents ? tidy(String(r.budget_cents / 100)) : "",
  start: (r?.desired_start ?? "").slice(0, 10),
  end: (r?.desired_end ?? "").slice(0, 10),
  notes: r?.notes ?? "",
  stage: r?.stage ?? "",
  source: "telephone",
});

/** Steps the person may set by hand. Once there is a quote, sending it moves the trip. */
function stagesOf(r: TravelRequest) {
  if (r.stage === "devis_envoye") return r.quotes?.length ? [] : STAGES.slice(2, 4);
  const at = STAGES.findIndex((s) => s.value === r.stage);
  return STAGES.slice(at, r.quotes?.length ? 3 : 4);
}

/** What is known about a trip: a new one, or one being corrected. */
export function VoyageDialog({ contactId, request: r, preferences, onSaved, ...props }: DialogProps & { contactId: number; request?: TravelRequest; preferences?: Preferences | null; onSaved: () => void }) {
  const id = useId();
  const [first] = useState(() => initial(r, preferences));
  const likes = !r && preferences ? [preferences.types?.join(", "), preferences.destinations, preferences.seasons?.join(", "), perPerson(preferences), preferences.needs].filter(Boolean).join(" ; ") : "";
  const [v, setV] = useState(first);
  const [checked, setChecked] = useState(false);
  const set = (k: keyof Values) => (value: string) => setV((p) => ({ ...p, [k]: value }));

  const errors = {
    destination: checked && !v.destination.trim() && (!r || first.destination) ? "Écrivez une destination." : undefined,
    budget: v.budget.trim() && !Number.isFinite(amount(v.budget)) ? "Montant illisible. Exemple : 3 500" : undefined,
    end: v.start && v.end && v.end < v.start ? "Le retour ne peut pas être avant le départ." : undefined,
  };
  const nights = v.start && v.end && !errors.end ? Math.round((Date.parse(v.end) - Date.parse(v.start)) / 86_400_000) : null;
  const travelers = Number(v.travelers) || 0;
  const step = (delta: number) => set("travelers")(String(Math.min(200, Math.max(1, travelers + delta))));
  const stages = r ? stagesOf(r) : [];
  const dirty = (Object.keys(v) as (keyof Values)[]).some((k) => k !== "source" && (k === "budget" ? tidy(v.budget) : v[k].trim()) !== first[k].trim());
  const wrong = (k: keyof typeof errors) => ({ "aria-invalid": !!errors[k], "aria-describedby": errors[k] ? `${id}-${k}` : undefined });
  const said = (k: keyof typeof errors) => errors[k] && <span id={`${id}-${k}`} role="alert" className="text-[13px] text-destructive">{errors[k]}</span>;

  function save() {
    const f = new FormData();
    f.set("destination", v.destination);
    f.set("travelers_count", v.travelers);
    f.set("budget", v.budget);
    f.set("desired_start", v.start);
    f.set("desired_end", v.end);
    f.set("notes", v.notes);
    if (!r) {
      f.set("source", v.source);
      return createRequest(contactId, f);
    }
    f.set("stage_from", first.stage);
    f.set("stage", v.stage);
    return updateRequest(contactId, r.id, {}, f);
  }

  return (
    <FormDialog
      {...props}
      title={r ? "Modifier le voyage" : "Nouveau voyage"}
      submit={r ? "Enregistrer" : "Ajouter le voyage"}
      dirty={dirty}
      check={() => { setChecked(true); return !errors.budget && !errors.end && (!!v.destination.trim() || (!!r && !first.destination)); }}
      save={save}
      onSaved={() => { toast.success(r ? "Voyage mis à jour." : "Voyage ajouté. Rappel demain à 9 h."); onSaved(); }}
    >
      {likes && <p className="rounded-lg bg-sunken px-3 py-2.5 text-pretty"><strong className="font-medium">Ses préférences.</strong> {likes}</p>}
      <Label text="Destination">
        <DestinationInput autoFocus={!r} placeholder="Choisir ou écrire" value={v.destination} onValueChange={set("destination")} {...wrong("destination")} />
        {said("destination")}
      </Label>
      <div className="grid grid-cols-2 items-start gap-3">
        <div className="flex flex-col gap-1.5">
          <span id={`${id}-n`} className="text-[13px] font-medium">Voyageurs</span>
          <div role="group" aria-labelledby={`${id}-n`} className="flex items-center gap-1.5">
            <Button type="button" variant="outline" size="icon" className="max-lg:size-11" aria-label="Un voyageur de moins" onClick={() => step(-1)} disabled={travelers <= 1}><Minus aria-hidden /></Button>
            <Input inputMode="numeric" value={v.travelers} onChange={(e) => set("travelers")(e.target.value.replace(/\D/g, "").slice(0, 3))} aria-labelledby={`${id}-n`} className="min-w-0 px-1 text-center tabular-nums" />
            <Button type="button" variant="outline" size="icon" className="max-lg:size-11" aria-label="Un voyageur de plus" onClick={() => step(1)} disabled={travelers >= 200}><Plus aria-hidden /></Button>
          </div>
        </div>
        <Label text="Budget (€)">
          <Input inputMode="decimal" value={v.budget} onChange={(e) => set("budget")(e.target.value.replace(/[^\d.,\s]/g, ""))} onBlur={() => set("budget")(tidy(v.budget))} className="tabular-nums" {...wrong("budget")} />
          {said("budget")}
        </Label>
        <Label text="Départ souhaité"><Input type="date" value={v.start} onChange={(e) => set("start")(e.target.value)} /></Label>
        <Label text="Retour souhaité">
          <Input type="date" value={v.end} min={v.start || undefined} onChange={(e) => set("end")(e.target.value)} {...wrong("end")} />
          {said("end") || (nights !== null && <span className="text-[13px] text-muted-foreground tabular-nums">{nights + 1} jour{nights > 0 ? "s" : ""}, {nights} nuit{nights > 1 ? "s" : ""}</span>)}
        </Label>
      </div>
      {!r && <Choice legend="Demandé par" name="source" options={CHANNELS} value={v.source} onChange={set("source")} />}
      <Label text="Demande du client">
        <Textarea rows={3} maxLength={5000} value={v.notes} onChange={(e) => set("notes")(e.target.value)} placeholder="Envies, contraintes, ce qui a été dit au téléphone…" />
      </Label>
      {stages.length > 1 && (
        <Label text="Étape">
          <select value={v.stage} onChange={(e) => set("stage")(e.target.value)} className={cn(fieldBase, "h-9 max-lg:h-11 max-lg:text-base")}>
            {stages.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <span className="text-[13px] text-muted-foreground">Elle avance toute seule quand vous notez un appel ou envoyez un devis.</span>
        </Label>
      )}
      <p className="text-[13px] text-muted-foreground">Seule la destination est obligatoire. Le reste peut attendre le prochain appel.</p>
    </FormDialog>
  );
}
