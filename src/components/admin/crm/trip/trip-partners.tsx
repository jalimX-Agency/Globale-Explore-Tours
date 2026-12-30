"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Phone, Plus } from "lucide-react";
import type { PartnerRole, TripDetail, TripPartner } from "@/lib/crm-types";
import { didText } from "@/lib/partner";
import { linkNewPartner, linkPartner, partnerOptions, unlinkPartner, type Option } from "@/app/admin/(crm)/crm/agences/actions";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { CountryInput } from "../partner/country-input";
import { LinkFields } from "../partner/link-fields";
import { PickInput } from "../partner/pick-input";
import { FormDialog, type DialogProps } from "../record/form-dialog";
import { Row } from "./dialogs";
import type { Applied, TripApi } from "./use-trip";

type Done = { ok?: boolean; error?: string; res?: Extract<Applied, { trip: TripDetail }> };

/** The agencies of a trip. An apporteur sees who runs it and whom to call, nothing to change. */
export function TripPartners({ api, admin }: { api: TripApi; admin: boolean }) {
  const { trip, apply, say } = api;
  const [dialog, setDialog] = useState<{ link?: TripPartner; n: number; open: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const list = trip.partners;
  if (!list || (!admin && list.length === 0)) return null;

  const ask = (link?: TripPartner) => (e: React.MouseEvent<HTMLElement>) => {
    opener.current = e.currentTarget;
    setDialog((d) => ({ link, n: (d?.n ?? 0) + 1, open: true }));
  };
  const close = () => setDialog((d) => d && { ...d, open: false });

  async function remove(p: TripPartner) {
    setBusy(true);
    const res = await apply(() => unlinkPartner(trip.id, p.id));
    setBusy(false);
    if (!res.trip) return void toast.error(res.error);
    say(`${p.name} : retirée du dossier.`, res, () => linkPartner(trip.id, p.id, { role: p.role, reference: p.reference }));
    title.current?.focus({ preventScroll: true });
  }

  return (
    <section aria-labelledby="agences" className="overflow-clip rounded-xl border border-line bg-card">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 p-4 sm:px-5">
        <h2 id="agences" ref={title} tabIndex={-1} className="font-display text-[17px] leading-tight font-medium outline-none">Agences partenaires</h2>
        {admin && <Button variant="ghost" size="sm" className="max-lg:h-11" aria-label="Lier une agence" onClick={ask()}><Plus aria-hidden />Lier</Button>}
      </div>
      {list.length === 0 && <p className="-mt-2 px-4 pb-4 text-sm text-muted-foreground sm:px-5">Aucune agence liée à ce voyage.</p>}
      <ul>
        {list.map((p) => (
          <li key={p.id} className="border-t border-line px-4 py-3 text-sm sm:px-5">
            {admin ? <Link href={`/admin/crm/agences/${p.id}`} className="font-medium break-words underline underline-offset-4 hover:text-brand-accent-dark">{p.name}</Link> : <p className="font-medium break-words">{p.name}</p>}
            <p className="text-[13px] break-words text-muted-foreground">{[didText(p.role), p.country, p.reference && `réf. ${p.reference}`].filter(Boolean).join(" · ")}</p>
            {p.urgent.map((c) => (
              <a key={c.name + c.phone} href={`tel:${c.phone}`} className="mt-1 flex min-h-9 items-center gap-2 font-semibold text-destructive tabular-nums underline-offset-4 hover:underline max-lg:min-h-11">
                <Phone aria-hidden className="size-4 shrink-0" />Urgence : {c.phone}
              </a>
            ))}
            {admin && (
              <div className="mt-1 -ml-3 flex gap-1">
                <Button variant="ghost" size="sm" className="max-lg:h-11" disabled={busy} aria-label={`Modifier le lien avec ${p.name}`} onClick={ask(p)}>Modifier</Button>
                <Button variant="ghost" size="sm" className="max-lg:h-11" disabled={busy} aria-label={`Retirer ${p.name} du dossier`} onClick={() => remove(p)}>Retirer</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {dialog && (
        <LinkDialog
          key={dialog.n}
          open={dialog.open}
          onClose={close}
          finalFocus={() => (opener.current?.isConnected ? opener.current : (title.current ?? true))}
          api={api}
          link={dialog.link}
          taken={list.map((p) => p.id)}
        />
      )}
    </section>
  );
}

function LinkDialog({ api, link, taken, ...props }: DialogProps & { api: TripApi; link?: TripPartner; taken: number[] }) {
  const { trip, apply, say } = api;
  const [agency, setAgency] = useState<Option | null>(null);
  /** The name and country of an agency that is not in the list yet. */
  const [fresh, setFresh] = useState<{ name: string; country: string } | null>(null);
  const [role, setRole] = useState<PartnerRole>(link?.role ?? "organise");
  const [reference, setReference] = useState(link?.reference ?? "");
  const [checked, setChecked] = useState(false);
  const create = (name: string) => { setFresh({ name, country: "" }); setAgency(null); setChecked(false); };
  const values = { role, reference: reference.trim() || null };

  return (
    <FormDialog<Done>
      {...props}
      title={link ? link.name : "Lier une agence"}
      submit={link ? "Enregistrer" : fresh ? "Créer et lier" : "Lier"}
      dirty={!!agency || !!fresh?.name.trim() || role !== (link?.role ?? "organise") || reference.trim() !== (link?.reference ?? "")}
      check={() => { setChecked(true); return !!link || (fresh ? !!fresh.name.trim() : !!agency); }}
      save={async () => {
        const res = await apply(() => link ? linkPartner(trip.id, link.id, values)
          : fresh ? linkNewPartner(trip.id, { ...values, name: fresh.name.trim(), country: fresh.country.trim() || null })
          : linkPartner(trip.id, agency!.value, values));
        return res.trip ? { ok: true, res } : { error: fresh && /existe déjà/.test(res.error) ? `${res.error} Choisissez-la dans la liste.` : res.error };
      }}
      onSaved={({ res }) => {
        const added = res!.trip.partners?.find((p) => !taken.includes(p.id));
        if (link) say("Enregistré.", res!, () => linkPartner(trip.id, link.id, { role: link.role, reference: link.reference }));
        else if (added) say(fresh ? `${added.name} : ajoutée à vos agences et liée.` : `${added.name} : liée au dossier.`, res!, () => unlinkPartner(trip.id, added.id));
        props.onClose();
      }}
    >
      {!link && !fresh && (
        <div>
          <Row label="Agence" error={checked && !agency ? "Choisissez une agence." : undefined}>
            {(a) => (
              <PickInput {...a} autoFocus load={async () => (await partnerOptions()).filter((o) => !taken.includes(o.value))} value={agency} onCreate={create}
                onChange={(o) => { setAgency(o); if (o?.role) setRole(o.role); }} none="Aucune autre agence dans la liste." placeholder="Nom ou pays" />
            )}
          </Row>
          {!agency && <Button type="button" variant="link" className="mt-1 h-auto min-h-8 px-0 max-lg:min-h-11" onClick={() => create("")}>Elle n&apos;est pas dans la liste</Button>}
        </div>
      )}
      {fresh && (
        <div>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Row label="Nom de l'agence" error={checked && !fresh.name.trim() ? "Écrivez le nom de l'agence." : undefined}>
              {(a) => <Input {...a} value={fresh.name} onChange={(e) => setFresh({ ...fresh, name: e.target.value })} maxLength={255} autoComplete="off" autoFocus required />}
            </Row>
            <Row label="Pays">{() => <CountryInput value={fresh.country} onChange={(e) => setFresh({ ...fresh, country: e.target.value })} />}</Row>
          </div>
          <Button type="button" variant="link" className="mt-1 h-auto min-h-8 px-0 max-lg:min-h-11" onClick={() => { setFresh(null); setChecked(false); }}>Choisir dans la liste</Button>
        </div>
      )}
      <LinkFields role={role} onRole={setRole} reference={reference} onReference={setReference} />
    </FormDialog>
  );
}
