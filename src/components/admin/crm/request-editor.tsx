"use client";

import { useId, useState } from "react";
import { Minus, Plus } from "lucide-react";
import type { TravelRequest } from "@/lib/crm-types";
import { updateRequest } from "@/app/admin/(crm)/crm/actions";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { DestinationInput } from "./destination-input";
import { InlineEditor, Label } from "./inline-editor";

type Values = { destination: string; travelers: string; budget: string; start: string; end: string; notes: string };

/** "3500,5" -> "3 500,5": shows how the amount was understood. Unreadable input is left as typed. */
function money(text: string): string {
  const raw = text.replace(/\s/g, "").replace(",", ".");
  const n = Number(raw);
  return raw && Number.isFinite(n) ? n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/\s/g, " ") : text.trim();
}

const initial = (r: TravelRequest): Values => ({
  destination: r.destination ?? "",
  travelers: r.travelers_count ? String(r.travelers_count) : "",
  budget: r.budget_cents ? money(String(r.budget_cents / 100)) : "",
  start: (r.desired_start ?? "").slice(0, 10),
  end: (r.desired_end ?? "").slice(0, 10),
  notes: r.notes ?? "",
});

/** Which block of the read view each field belongs to (the view marks its blocks with data-fact). */
const FACT: Record<keyof Values, string | null> = {
  destination: null, travelers: "voyageurs", budget: "budget", start: "dates", end: "dates", notes: "notes",
};

const DAY = 86_400_000;

/** The top of a request card: what is known about the trip, editable in place. */
export function RequestEditor({ contactId, r, head, chip, view }: {
  contactId: number;
  r: TravelRequest;
  head: React.ReactNode;
  chip: React.ReactNode;
  view: React.ReactNode;
}) {
  const panelId = useId();
  const [v, setV] = useState<Values>(() => initial(r));

  const start = initial(r);
  const differs = (k: keyof Values) => (k === "budget" ? money(v.budget) : v[k].trim()) !== start[k].trim();
  const changedKeys = (Object.keys(v) as (keyof Values)[]).filter(differs);
  const budgetError = v.budget.trim() && !Number.isFinite(Number(v.budget.replace(/\s/g, "").replace(",", "."))) ? "Montant illisible. Exemple : 3 500" : null;
  const dateError = v.start && v.end && v.end < v.start ? "Le retour ne peut pas être avant le départ." : null;
  const nights = v.start && v.end && !dateError ? Math.round((Date.parse(v.end) - Date.parse(v.start)) / DAY) : null;
  const set = (k: keyof Values) => (value: string) => setV((p) => ({ ...p, [k]: value }));
  const travelers = Number(v.travelers) || 0;
  const step = (delta: number) => set("travelers")(String(Math.min(200, Math.max(1, travelers + delta))));

  function save() {
    const fd = new FormData();
    fd.set("destination", v.destination);
    fd.set("travelers_count", v.travelers);
    fd.set("budget", v.budget);
    fd.set("desired_start", v.start);
    fd.set("desired_end", v.end);
    fd.set("notes", v.notes);
    return updateRequest(contactId, r.id, {}, fd);
  }

  return (
    <InlineEditor
      editLabel="Modifier la demande"
      savedLabel="Demande mise à jour"
      head={head}
      chip={chip}
      view={view}
      version={r}
      dirty={changedKeys.length > 0}
      changed={[...new Set(changedKeys.map((k) => FACT[k]).filter((f): f is string => !!f))]}
      onOpen={() => setV(initial(r))}
      save={save}
    >
      <Label text="Destination">
        <DestinationInput name="destination" value={v.destination} onValueChange={set("destination")} />
      </Label>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <span id={`${panelId}-trav`} className="text-[13px] font-medium">Voyageurs</span>
          <div role="group" aria-labelledby={`${panelId}-trav`} className="flex items-center gap-2">
            <Button type="button" variant="outline" size="icon-sm" aria-label="Un voyageur de moins" onClick={() => step(-1)} disabled={travelers <= 1}>
              <Minus className="size-4" aria-hidden />
            </Button>
            <Input
              inputMode="numeric"
              value={v.travelers}
              onChange={(e) => set("travelers")(e.target.value.replace(/\D/g, "").slice(0, 3))}
              aria-labelledby={`${panelId}-trav`}
              className="w-16 text-center tabular-nums"
            />
            <Button type="button" variant="outline" size="icon-sm" aria-label="Un voyageur de plus" onClick={() => step(1)} disabled={travelers >= 200}>
              <Plus className="size-4" aria-hidden />
            </Button>
          </div>
        </div>

        <Label text="Budget">
          <div className="relative">
            <Input
              inputMode="decimal"
              placeholder="ex. 3500"
              value={v.budget}
              onChange={(e) => set("budget")(e.target.value.replace(/[^\d.,\s]/g, ""))}
              onBlur={() => set("budget")(money(v.budget))}
              aria-invalid={!!budgetError}
              aria-describedby={budgetError ? `${panelId}-budget-err` : undefined}
              className="pr-8 tabular-nums"
            />
            <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">€</span>
          </div>
          {budgetError && <span id={`${panelId}-budget-err`} role="alert" className="text-[13px] text-destructive">{budgetError}</span>}
        </Label>
      </div>

      <div className="space-y-1.5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Label text="Départ souhaité">
            <Input type="date" value={v.start} onChange={(e) => set("start")(e.target.value)} />
          </Label>
          <Label text="Retour souhaité">
            <Input
              type="date"
              value={v.end}
              min={v.start || undefined}
              onChange={(e) => set("end")(e.target.value)}
              aria-invalid={!!dateError}
              aria-describedby={dateError ? `${panelId}-date-err` : undefined}
            />
          </Label>
        </div>
        {dateError ? (
          <p id={`${panelId}-date-err`} role="alert" className="text-[13px] text-destructive sm:pl-[calc(50%+0.5rem)]">{dateError}</p>
        ) : nights !== null ? (
          <p className="text-[13px] text-muted-foreground tabular-nums sm:pl-[calc(50%+0.5rem)]">{nights + 1} jour{nights > 0 ? "s" : ""} · {nights} nuit{nights > 1 ? "s" : ""}</p>
        ) : null}
      </div>

      <Label text="Message du client">
        <Textarea
          rows={4}
          maxLength={5000}
          value={v.notes}
          onChange={(e) => set("notes")(e.target.value)}
          placeholder="Envies, contraintes, ce qui a été dit au téléphone…"
        />
      </Label>
    </InlineEditor>
  );
}
