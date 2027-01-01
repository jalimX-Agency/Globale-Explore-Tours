"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { Tag } from "@/lib/crm-types";
import { changeTags, listTags, saveTags } from "@/app/admin/(crm)/crm/work-actions";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";
import { Label } from "../inline-editor";
import { Choices, FormDialog, type DialogProps } from "../record/form-dialog";

type Change = { from: string; to: string | null };

const LINK = "cursor-pointer justify-self-start rounded-sm text-left text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11";
const fiches = (n: number) => `${n} fiche${n > 1 ? "s" : ""}`;
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Tags of one client, or tags to add to several. */
export function TagDialog({ people, isAdmin, onSaved, ...props }: DialogProps & {
  people: { id: number; name: string; tags?: string[] }[];
  isAdmin: boolean;
  onSaved: () => void;
}) {
  const [who] = useState(people); // the title stays put while the window closes
  const one = who.length === 1 ? who[0] : null;
  const [have, setHave] = useState(one?.tags ?? []);
  const [ticked, setTicked] = useState(have);
  const [name, setName] = useState("");
  const [known, setKnown] = useState<Tag[] | "failed" | null>(null);
  const [managing, setManaging] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [empty, setEmpty] = useState(false);

  useEffect(() => {
    let stale = false;
    listTags().then((t) => { if (!stale) setKnown(t); }, () => { if (!stale) setKnown("failed"); });
    return () => { stale = true; };
  }, [attempt]);

  if (managing && Array.isArray(known)) {
    return (
      <ManageTags
        {...props}
        tags={known}
        onClose={() => setManaging(false)}
        onSaved={(changes) => {
          // Renamed to a tag that exists under another spelling: the CRM keeps the existing one.
          const kept = known.map((t) => t.name).filter((n) => !changes.some((c) => c.from === n));
          const final = (to: string) => kept.find((n) => plain(n) === plain(to)) ?? to;
          const now = (list: string[]) => [...new Set(list.flatMap((t) => { const c = changes.find((x) => x.from === t); return c ? (c.to ? [final(c.to)] : []) : [t]; }))];
          setHave(now);
          setTicked(now);
          setKnown(null);
          setAttempt((n) => n + 1);
          setManaging(false);
        }}
      />
    );
  }

  const names = [...new Set([...(Array.isArray(known) ? known.map((t) => t.name) : []), ...have])].sort((a, b) => a.localeCompare(b, "fr"));
  // What is typed and already exists is the same tag: say so before it is saved.
  const same = name.trim() ? names.find((n) => plain(n) === plain(name)) : undefined;
  const chosen = [...ticked, ...(name.trim() ? [name.trim()] : [])];

  return (
    <FormDialog
      {...props}
      title={one ? `Étiquettes de ${one.name}` : `Ajouter des étiquettes à ${fiches(who.length)}`}
      submit={one ? "Enregistrer" : "Ajouter"}
      dirty={!!name.trim() || ticked.length !== have.length || ticked.some((t) => !have.includes(t))}
      check={() => { setEmpty(!one && chosen.length === 0); return !!one || chosen.length > 0; }}
      save={() => saveTags(who.map((p) => p.id), chosen)}
      onSaved={() => { toast.success(one ? "Étiquettes enregistrées." : `${fiches(who.length)} étiquetée${who.length > 1 ? "s" : ""}.`); onSaved(); }}
    >
      {known === null && names.length === 0 && <div aria-hidden className="flex gap-1.5">{[20, 28, 16].map((w) => <span key={w} style={{ width: w * 4 }} className="h-9 rounded-full bg-sunken max-lg:h-11" />)}</div>}
      {known === "failed" && <p role="alert">Les étiquettes de l&apos;équipe n&apos;ont pas répondu. <button type="button" className={LINK} onClick={() => { setKnown(null); setAttempt((n) => n + 1); }}>Réessayer</button></p>}
      {names.length > 0 && <Choices legend="Déjà utilisées par l'équipe" options={names} value={ticked} onChange={(v) => { setTicked(v); setEmpty(false); }} />}
      <Label text="Nouvelle étiquette">
        <Input value={name} maxLength={30} autoComplete="off" placeholder="Ex. Anniversaire de mariage" aria-invalid={empty} aria-describedby={empty ? "tag-empty" : undefined} onChange={(e) => { setName(e.target.value); setEmpty(false); }} />
        {empty && <span id="tag-empty" role="alert" className="text-[13px] text-destructive">Choisissez une étiquette, ou écrivez-en une.</span>}
        {same && <span role="status" className="text-[13px] text-muted-foreground">« {same} » existe déjà : c&apos;est elle qui sera mise.</span>}
      </Label>
      <p className="text-[13px] text-muted-foreground">Toute l&apos;équipe voit les mêmes étiquettes. La personne aussi, si elle demande ses données.</p>
      {isAdmin && Array.isArray(known) && known.length > 0 && <button type="button" className={LINK} onClick={() => setManaging(true)}>Renommer ou retirer une étiquette partout</button>}
    </FormDialog>
  );
}

function ManageTags({ tags, onSaved, ...props }: DialogProps & { tags: Tag[]; onSaved: (changes: Change[]) => void }) {
  const [rows, setRows] = useState(() => tags.map((t) => ({ ...t, to: t.name as string | null })));
  const list = useRef<HTMLUListElement>(null);
  const set = (from: string, to: string | null) => setRows((r) => r.map((x) => (x.name === from ? { ...x, to } : x)));
  // An emptied field is a slip, not a removal: "Retirer" says it plainly.
  const changes = rows.flatMap((r): Change[] => (r.to === null ? [{ from: r.name, to: null }] : r.to.trim() && r.to.trim() !== r.name ? [{ from: r.name, to: r.to.trim() }] : []));
  const removed = rows.filter((r) => r.to === null);

  return (
    <FormDialog
      {...props}
      title="Étiquettes de l'équipe"
      submit="Enregistrer"
      dirty={changes.length > 0}
      save={async () => (changes.length ? changeTags(changes) : { ok: true })}
      onSaved={() => { if (changes.length) toast.success("Étiquettes mises à jour partout."); onSaved(changes); }}
    >
      <ul ref={list} className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[minmax(0,1fr)_4.5rem_6.5rem]">
            {r.to === null
              ? <span className="truncate text-muted-foreground line-through">{r.name}</span>
              : <Input value={r.to} maxLength={30} aria-label={`Nom de l'étiquette ${r.name}`} onChange={(e) => set(r.name, e.target.value)} onBlur={() => !r.to?.trim() && set(r.name, r.name)} />}
            <span className={cn("text-[13px] text-muted-foreground tabular-nums max-sm:col-start-1 max-sm:row-start-2")}>{fiches(r.count ?? 0)}</span>
            <Button type="button" size="sm" variant="outline" className="max-lg:h-11 max-sm:col-start-2 max-sm:row-start-1" aria-label={r.to === null ? `Garder ${r.name}` : `Retirer ${r.name} partout`} onClick={() => set(r.name, r.to === null ? r.name : null)}>
              {r.to === null ? "Garder" : "Retirer"}
            </Button>
          </li>
        ))}
      </ul>
      {removed.length > 0 && <p role="status" className="text-[13px]">{removed.length > 1 ? `${removed.length} étiquettes seront retirées` : `« ${removed[0].name} » sera retirée`} de toutes les fiches. Les fiches restent.</p>}
      <p className="text-[13px] text-muted-foreground">Deux étiquettes au même nom n&apos;en font plus qu&apos;une.</p>
    </FormDialog>
  );
}
