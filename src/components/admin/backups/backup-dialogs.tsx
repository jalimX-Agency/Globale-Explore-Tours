"use client";

import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { when } from "@/lib/account";
import { belongings, contents, copyName, fileSize, lower, type Copy, type ErasedClient, type Losses } from "@/lib/backup";
import { checkKey, erasedClients, lossesOf, recoverClients, type Answer } from "@/app/admin/(dashboard)/reglages/sauvegardes/actions";
import { bulkContacts } from "@/app/admin/(crm)/crm/actions";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { CopyButton } from "../ds/copy-button";
import { FormDialog } from "../crm/record/form-dialog";
import { Problem } from "../crm/quote/quote-parts";
import { listNames } from "../crm/selection";
import { Row } from "../crm/trip/dialogs";
import { PasswordInput } from "../account/password-input";

type Props = { onClose: () => void; finalFocus: () => HTMLElement | true };
const BOX = "rounded-lg border border-line bg-sunken/60 px-3.5 py-3 text-[13px]";

export const downloadHref = (id: number) => `/admin/reglages/sauvegardes/${id}/fichier`;

/** Asks once, when the window opens. */
function useAsked<T>(ask: () => Promise<Answer<T>>): Answer<T> | null {
  const [answer, setAnswer] = useState<Answer<T> | null>(null);
  useEffect(() => {
    let here = true;
    ask().catch((): Answer<T> => ({ error: "Le CRM n'a pas répondu. Fermez, puis réessayez." })).then((a) => here && setAnswer(a));
    return () => { here = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return answer;
}

function Tick({ checked, onChange, error, children }: { checked: boolean; onChange: (v: boolean) => void; error?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3 max-lg:min-h-11 max-lg:items-center">
        <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} aria-invalid={!!error} aria-describedby={error ? id : undefined} className="mt-0.5 max-lg:mt-0" />
        <span>{children}</span>
      </label>
      {error && <p id={id} role="alert" className="mt-1 text-[13px] text-destructive">{error}</p>}
    </div>
  );
}

/** One copy, and everything it can be used for. */
export function CopyDialog({ c, go, onRetry, onClose, finalFocus }: Props & { c: Copy; go: (what: "find" | "trial" | "back") => void; onRetry: () => void }) {
  const row = (title: string, text: string, action: React.ReactNode) => (
    <li className="flex items-center justify-between gap-4 py-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
      <span className="min-w-0"><span className="block font-medium">{title}</span><span className="block text-[13px] text-muted-foreground">{text}</span></span>
      {action}
    </li>
  );
  const button = (label: string, onClick: () => void, danger = false) => <Button size="sm" variant={danger ? "destructive" : "outline"} className="shrink-0" onClick={onClick}>{label}</Button>;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent finalFocus={finalFocus} className={cn(phoneSheet, TOUCH, "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-lg")}>
        <div className="pr-10">
          <DialogTitle>{copyName(c)}</DialogTitle>
          <p className="mt-2 text-[13px] text-muted-foreground">{c.state === "complete" ? `${contents(c.counts!)}. ${fileSize(c.size)}, chiffrée.` : c.state === "en_cours" ? "Copie en cours" : "Copie échouée"}</p>
        </div>
        {c.lost.length > 0 && (
          <p className="rounded-lg bg-[var(--color-status-warning-soft)] px-3.5 py-3 text-[13px] text-[var(--color-status-warning-text)]">
            {c.lost.length > 1 ? "Le CRM n'a plus le fichier de ces documents" : "Le CRM n'a plus le fichier de ce document"} : {listNames(c.lost)}. Déposez-{c.lost.length > 1 ? "les" : "le"} de nouveau dans le dossier. Tout le reste est dans la copie.
          </p>
        )}
        {c.state === "echouee" ? <p>{c.error} Le plus souvent, cela passe en réessayant. Si l&apos;échec se répète, vérifiez chez Cloudflare que l&apos;espace des sauvegardes existe toujours et que son accès n&apos;a pas expiré.</p>
          : c.state === "en_cours" ? <p>Elle avance étape par étape. Si elle s&apos;est arrêtée, relancez-la : elle reprend où elle en était.</p>
          : !c.openable ? <p>Cette copie a été faite avec une ancienne clé de secours. Pour la lire, il faut remettre cette clé dans les variables du CRM.</p>
          : (
            <ul className="divide-y divide-line border-y border-line">
              {row("Un client effacé par erreur", "Le reprendre dans cette copie, sans toucher au reste.", button("Le retrouver", () => go("find")))}
              {row("Vérifier qu'elle marche", "La remettre en place à part et comparer. Le CRM ne bouge pas.", button("Essayer", () => go("trial")))}
              {row("En garder une chez vous", "Le fichier est illisible sans la clé de secours.", <a href={downloadHref(c.id)} download onClick={onClose} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "shrink-0 max-lg:min-h-11")}>Télécharger</a>)}
              {row("Tout remettre comme avant", "Le CRM entier revient à cette date.", button("Revenir à cette date", () => go("back"), true))}
            </ul>
          )}
        <DialogFooter className="sticky -bottom-5 z-10 bg-card">
          <Button variant="outline" onClick={onClose}>Fermer</Button>
          {c.state !== "complete" && <Button onClick={onRetry}>{c.state === "en_cours" ? "Reprendre" : "Réessayer"}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Clients deleted lately, with the copy that remembers them best. */
export function FindDialog({ copy, ...props }: Props & { copy?: Copy }) {
  const answer = useAsked(() => erasedClients(copy?.id));
  const [picked, setPicked] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);
  const list = answer?.data?.data ?? [];
  const chosen = list.filter((c) => picked.includes(c.id));

  if (!answer || answer.error || !list.length) {
    return (
      <Dialog open onOpenChange={(o) => !o && props.onClose()}>
        <DialogContent finalFocus={props.finalFocus} className={cn(phoneSheet, TOUCH, "sm:max-w-lg")}>
          <DialogTitle className="pr-10">Retrouver un client</DialogTitle>
          {!answer ? <p role="status" className="text-muted-foreground">Lecture des copies…</p>
            : answer.error ? <Problem>{answer.error}</Problem>
            : <p>{copy ? "Tous les clients de cette copie sont encore dans le CRM." : "Aucun client de vos copies n'a été effacé."} Il est peut-être archivé : cherchez-le dans Prospects &amp; clients, onglet « Archivés ».</p>}
          <DialogFooter><Button variant="outline" onClick={props.onClose}>Fermer</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <FormDialog<Answer<{ ids: number[] }>>
      {...props}
      open
      title="Retrouver un client"
      submit="Remettre dans le CRM"
      busy="Remise en place…"
      dirty={false}
      check={() => { setChecked(true); return chosen.length > 0; }}
      save={() => recoverClients(chosen.map(({ id, copy }) => ({ id, copy })))}
      onSaved={(res) => {
        const ids = res.data!.ids;
        const undo = async () => {
          const r = await bulkContacts(ids, "delete").catch(() => null);
          if (r && !r.error) toast.success("C'est défait.");
          else toast.error("Le CRM n'a pas répondu. Effacez la fiche depuis Prospects.");
        };
        toast.success(chosen.length > 1 ? `${ids.length} clients sont de retour.` : `${chosen[0].name} est de retour, avec ${belongings(chosen[0])}.`, { action: { label: "Défaire", onClick: undo }, duration: 10_000 });
        props.onClose();
      }}
    >
      <p className="-mt-2 text-muted-foreground">Avec tout ce qui allait avec, tel que dans la dernière copie où il existe. Le reste du CRM ne bouge pas.</p>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium">Effacés depuis la plus ancienne copie</legend>
        <ul className="max-h-[45dvh] space-y-2 overflow-y-auto">
          {list.map((c) => <Erased key={c.id} c={c} on={picked.includes(c.id)} set={(on) => setPicked((p) => (on ? [...p, c.id] : p.filter((x) => x !== c.id)))} />)}
        </ul>
        {checked && !chosen.length && <p role="alert" className="mt-1.5 text-[13px] text-destructive">Choisissez au moins un client.</p>}
      </fieldset>
      <p className="text-[13px] text-muted-foreground">Il a demandé lui-même à être effacé ? Laissez-le effacé : c&apos;est son droit.</p>
    </FormDialog>
  );
}

function Erased({ c, on, set }: { c: ErasedClient; on: boolean; set: (on: boolean) => void }) {
  return (
    <li>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 has-data-checked:border-foreground has-data-checked:bg-sunken">
        <Checkbox checked={on} onCheckedChange={(v) => set(v === true)} className="mt-0.5" />
        <span className="min-w-0">
          <span className="block font-medium">{c.name}</span>
          <span className="block text-[13px] text-muted-foreground">{belongings(c)}</span>
          <span className="block text-[13px] text-muted-foreground">Effacé : {lower(when(c.at))}{c.by ? `, par ${c.by}` : ""}</span>
        </span>
      </label>
    </li>
  );
}

const LOST: [keyof Losses["lost"], string][] = [["clients", "Clients"], ["requests", "Demandes"], ["quotes", "Devis"], ["trips", "Dossiers"], ["payments", "Paiements notés"], ["documents", "Documents"], ["exchanges", "Échanges et notes"]];

export function ReturnDialog({ c, undo, goBack, onFind, ...props }: Props & { c: Copy; undo: boolean; goBack: (password: string, without: number[]) => Promise<Answer<unknown>>; onFind: () => void }) {
  const answer = useAsked(() => lossesOf(c.id));
  const [password, setPassword] = useState("");
  const [told, setTold] = useState(false);
  const [keep, setKeep] = useState(true);
  const [checked, setChecked] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const lost = LOST.filter(([k]) => answer?.data?.lost[k]);
  const erased = answer?.data?.erased ?? [];
  return (
    <FormDialog<Answer<unknown>>
      {...props}
      open
      title={undo ? "Revenir à avant ?" : "Revenir à cette date ?"}
      submit={undo ? "Revenir à avant" : "Revenir à cette date"}
      busy="Préparation…"
      danger
      dirty={false}
      check={() => { setChecked(true); return !!answer?.ok && told && !!password; }}
      save={async () => {
        const res = await goBack(password, keep ? erased.map((e) => e.id) : []);
        if (!res.field) return res;
        setWrong(res.error ?? null);
        return { error: "Vérifiez votre mot de passe." };
      }}
      onSaved={props.onClose}
    >
      <p className="-mt-2 text-muted-foreground">
        {undo ? `Le CRM reprend l'état d'avant le retour : ${lower(copyName(c))}.` : <>Copie : {lower(copyName(c))}. Un seul client à récupérer ? <button type="button" onClick={onFind} className="cursor-pointer font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:inline-flex max-lg:min-h-11 max-lg:items-center">Retrouvez-le seul</button></>}
      </p>
      <section aria-live="polite">
        <h3 className="mb-1 font-medium">Ce qui a été fait depuis disparaît</h3>
        {!answer ? <p className="text-muted-foreground">Lecture de la copie…</p> : answer.error ? <Problem>{answer.error}</Problem> : (
          <>
            {lost.length > 0 && (
              <ul className="divide-y divide-line">
                {lost.map(([k, label]) => <li key={k} className="flex justify-between py-1.5"><span>{label}</span><span className="font-medium tabular-nums">{answer.data!.lost[k]}</span></li>)}
              </ul>
            )}
            <p className="mt-1 text-[13px] text-muted-foreground">{lost.length ? "Et toutes les modifications faites depuis." : "Rien n'a été ajouté depuis, mais les modifications faites depuis sont perdues."}</p>
          </>
        )}
      </section>
      <div className={cn(BOX, "space-y-1.5")}>
        <p>D&apos;abord, le CRM fait une copie de maintenant : vous pourrez annuler.</p>
        <p>Les mots de passe, les accès, le compte bancaire et les désinscriptions restent ceux d&apos;aujourd&apos;hui. Toute l&apos;équipe est déconnectée quelques minutes.</p>
      </div>
      {erased.length > 0 && <Tick checked={keep} onChange={setKeep}>Laisser effacés les clients effacés depuis ({listNames(erased.map((e) => e.name))})</Tick>}
      <Tick checked={told} onChange={setTold} error={checked && !told ? "Prévenez l'équipe d'abord : son travail en cours serait perdu." : undefined}>J&apos;ai prévenu l&apos;équipe</Tick>
      <Row label="Votre mot de passe" error={wrong ?? (checked && !password ? "Écrivez votre mot de passe pour confirmer." : undefined)}>
        {(p) => <PasswordInput {...p} value={password} onChange={(e) => { setPassword(e.target.value); setWrong(null); }} autoComplete="current-password" />}
      </Row>
    </FormDialog>
  );
}

const PLACES = "Où la garder : dans un gestionnaire de mots de passe, et sur papier au coffre. Jamais par email.";

export function KeyDialog(props: Props) {
  const [key, setKey] = useState("");
  const [checked, setChecked] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  return (
    <FormDialog<Answer<unknown>>
      {...props}
      open
      title="Vérifier la clé de secours"
      submit="Vérifier"
      busy="Vérification…"
      dirty={false}
      check={() => { setChecked(true); return !!key.trim(); }}
      save={async () => {
        const res = await checkKey(key);
        if (!res.field) return res;
        setWrong(res.error ?? null);
        return { error: "Les copies actuelles ne s'ouvrent qu'avec la bonne clé." };
      }}
      onSaved={() => { toast.success("C'est la bonne clé. Gardez-la bien."); props.onClose(); }}
    >
      <p className="-mt-2 text-muted-foreground">Collez la clé que vous avez gardée. Le CRM dit seulement si c&apos;est la bonne.</p>
      <Row label="Clé de secours" error={wrong ?? (checked && !key.trim() ? "Collez votre clé." : undefined)}>
        {(p) => <Input {...p} value={key} onChange={(e) => { setKey(e.target.value); setWrong(null); }} autoComplete="off" spellCheck={false} maxLength={500} className="font-mono" autoFocus />}
      </Row>
      <p className={BOX}>{PLACES}</p>
    </FormDialog>
  );
}

/** Made in this browser: neither the site nor the CRM ever sees it before it is put in Railway by hand. */
export function NewKeyDialog({ onClose, finalFocus }: Props) {
  const [key] = useState(() => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(33)))).replace(/\+/g, "-").replace(/\//g, "_"));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent finalFocus={finalFocus} className={cn(phoneSheet, TOUCH, "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-lg")}>
        <DialogTitle className="pr-10">Votre clé de secours</DialogTitle>
        <p className="text-muted-foreground">Elle n&apos;est affichée qu&apos;ici, une seule fois. Sans elle, les copies sont illisibles, même pour nous.</p>
        <div className="flex items-center gap-2 rounded-lg border border-line-strong bg-sunken/60 py-2 pr-2 pl-3">
          <code className="min-w-0 flex-1 text-[13px] break-all">{key}</code>
          <CopyButton value={key} label="la clé" />
        </div>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>Gardez-la d&apos;abord dans votre gestionnaire de mots de passe.</li>
          <li>Dans Railway, service du CRM, onglet Variables, ajoutez <code className="text-[13px]">BACKUP_KEY</code> avec cette valeur.</li>
          <li>Quand le CRM a redémarré, revenez ici et vérifiez-la.</li>
        </ol>
        <p className={BOX}>{PLACES}</p>
        <DialogFooter><Button onClick={onClose}>Je l&apos;ai gardée</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

