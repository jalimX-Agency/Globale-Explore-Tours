"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { frDate } from "@/lib/crm-types";
import type { Company, RegisterPage } from "@/lib/personal-data";
import { count } from "@/lib/trip";
import { saveCompany } from "@/app/admin/(crm)/crm/personal-data-actions";
import { Label } from "@/components/admin/crm/inline-editor";
import { FormDialog } from "@/components/admin/crm/record/form-dialog";
import { Chip } from "@/components/admin/ds/chip";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";

const CARD = "@container overflow-clip rounded-xl border border-line bg-card";
const TITLE = "font-display text-[17px] leading-tight font-medium outline-none";
const NOTE = "block text-[13px] text-muted-foreground";
const COMPANIES = "@2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_9rem_9rem]";
const KEPT = "@2xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,1fr)]";
const ROW = "relative grid gap-x-4 gap-y-1.5 border-t border-line px-4 py-3 text-sm sm:px-5";

/** Who holds the agency's data, then what is held and for how long. */
export function Register({ page: { companies, kept } }: { page: RegisterPage }) {
  const [asked, setAsked] = useState<{ company: Company; n: number } | null>(null);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const missing = companies.filter((c) => !c.country || !c.agreed_on).length;

  return (
    <>
      <section aria-labelledby="prestataires" className={CARD}>
        <div className="px-4 py-3.5 sm:px-5">
          <h2 id="prestataires" className={TITLE}>Prestataires qui gardent des données</h2>
          <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">{missing ? `${count(missing, "prestataire")} à compléter` : "Tout est complet"}</p>
        </div>
        <div aria-hidden className={cn("hidden gap-x-4 border-t border-line bg-sunken px-5 py-2.5 @2xl:grid", COMPANIES)}>
          {["Prestataire", "Données", "Pays", "Accord signé"].map((h) => <span key={h} className="eyebrow">{h}</span>)}
        </div>
        <ul>
          {companies.map((c) => (
            <li key={c.key} className={cn(ROW, "hover:bg-sunken/60 @2xl:items-center", COMPANIES)}>
              <div className="min-w-0">
                <button type="button" className="cursor-pointer text-left font-semibold outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-brand-accent focus-visible:after:ring-inset"
                  onClick={(e) => { opener.current = e.currentTarget; setAsked((a) => ({ company: c, n: (a?.n ?? 0) + 1 })); setOpen(true); }}>{c.name}</button>
                <span className={NOTE}>{c.role}</span>
              </div>
              <span>{c.data}</span>
              <span className="flex flex-wrap gap-2 @2xl:contents">
                <span>{c.country ?? <Chip tone="warn">Pays à noter</Chip>}</span>
                <span className="tabular-nums">{c.agreed_on ? <Chip tone="money">Le {frDate(c.agreed_on)}</Chip> : <Chip tone="warn"><span className="@2xl:hidden">Accord&nbsp;</span>à vérifier</Chip>}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="gardees" className={CARD}>
        <div className="px-4 py-3.5 sm:px-5">
          <h2 id="gardees" className={TITLE}>Ce que nous gardons</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Les durées suivent vos réglages.</p>
        </div>
        <div aria-hidden className={cn("hidden gap-x-4 border-t border-line bg-sunken px-5 py-2.5 @2xl:grid", KEPT)}>
          {["Pourquoi", "Données", "Combien de temps"].map((h) => <span key={h} className="eyebrow">{h}</span>)}
        </div>
        <ul>
          {kept.map((k) => (
            <li key={k.name} className={cn(ROW, KEPT)}>
              <span className="min-w-0"><span className="font-semibold">{k.name}</span><span className={NOTE}>{k.why}</span></span>
              <span>{k.data}</span>
              <span className="tabular-nums">{k.time}<span className={NOTE}>{k.basis}</span></span>
            </li>
          ))}
        </ul>
      </section>

      {asked && <CompanyDialog key={asked.n} open={open} company={asked.company} finalFocus={() => opener.current ?? true} onClose={() => setOpen(false)} />}
    </>
  );
}

function CompanyDialog({ open, company: c, finalFocus, onClose }: { open: boolean; company: Company; finalFocus: () => HTMLElement | true; onClose: () => void }) {
  const [country, setCountry] = useState(c.country ?? "");
  const [day, setDay] = useState(c.agreed_on ?? "");
  const [wrong, setWrong] = useState<string | null>(null);
  const today = new Date().toLocaleDateString("sv-SE");
  return (
    <FormDialog open={open} onClose={onClose} finalFocus={finalFocus} title={c.name} submit="Enregistrer" dirty={country !== (c.country ?? "") || day !== (c.agreed_on ?? "")}
      check={() => { const w = day > today ? "Cette date n'est pas encore passée." : null; setWrong(w); return !w; }}
      save={async () => {
        const res = await saveCompany(c.key, { country: country.trim() || null, agreed_on: day || null });
        return res.error ? { error: res.error } : { ok: true };
      }}
      onSaved={() => { toast.success("Enregistré."); onClose(); }}>
      <p className="text-sm">{c.role}. {c.data}.</p>
      <Label text="Pays où sont les données">
        <Input value={country} maxLength={100} placeholder="Allemagne" onChange={(e) => setCountry(e.target.value)} />
      </Label>
      <Label text="Accord de traitement signé le">
        <Input type="date" value={day} max={today} aria-invalid={!!wrong} onChange={(e) => { setDay(e.target.value); setWrong(null); }} />
        {wrong ? <span role="alert" className="text-[13px] text-destructive">{wrong}</span>
          : <span className="text-[13px] text-muted-foreground">Le contrat qui oblige le prestataire à protéger les données. Laissez vide s&apos;il n&apos;est pas encore signé.</span>}
      </Label>
    </FormDialog>
  );
}
