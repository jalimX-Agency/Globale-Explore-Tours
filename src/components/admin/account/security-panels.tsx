"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PASSWORD_MIN, shortDay, when, type Security } from "@/lib/account";
import { changePassword, disableTwoFactor, signOutDevice } from "@/app/admin/(crm)/profil/actions";
import { Chip } from "@/components/admin/ds/chip";
import { Panel } from "@/components/admin/ds/panel";
import { Button } from "@/components/admin/ui/button";
import { FormDialog } from "../crm/record/form-dialog";
import { Row } from "../crm/trip/dialogs";
import { PasswordInput } from "./password-input";
import { TwoFactorDialog, type TwoFactorMode } from "./two-factor-dialog";

type Open = TwoFactorMode | "disable" | "password";

/** `usedCode`: this session was just opened with a recovery code. */
export function SecurityPanels({ two_factor: tf, devices, usedCode }: Security & { usedCode: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<Open | null>(null);
  const [pending, start] = useTransition();
  const opener = useRef<HTMLElement | null>(null);
  const ask = (e: React.MouseEvent<HTMLElement>, what: Open) => { opener.current = e.currentTarget; setOpen(what); };
  const close = () => setOpen(null);
  const finalFocus = (): HTMLElement | true => (opener.current?.isConnected ? opener.current : true);
  const done = () => { setOpen(null); router.refresh(); };
  const others = devices.filter((d) => !d.here);
  const few = tf.codes_left <= 2;
  const byEmail = tf.by === "email";
  const windows: Open[] = ["activate", "phone", "codes", "app", "email"];

  const signOut = (id: number | null, said: string) => start(async () => {
    try {
      const res = await signOutDevice(id);
      if (!res.ok) return void toast.error(res.error);
      toast.success(said);
      router.refresh();
    } catch {
      toast.error("Le CRM n'a pas répondu. Réessayez.");
    }
  });

  return (
    <>
      <div id="verification" className="scroll-mt-20">
        <Panel title="Double vérification" action={tf.on ? <Chip tone="money">Active</Chip> : <Chip tone={tf.required ? "warn" : "neutral"}>Pas activée</Chip>}>
          {tf.on && byEmail ? (
            <div className="space-y-3 text-sm">
              <p>Après votre mot de passe, le CRM envoie un code à <strong className="font-medium break-words">{tf.email}</strong>.</p>
              <p className="text-muted-foreground">Une application sur votre téléphone est plus sûre : elle ne dépend pas de votre boîte email.</p>
              <div className="flex flex-wrap gap-2 max-lg:[&>*]:min-h-11">
                <Button variant="outline" onClick={(e) => ask(e, "app")}>Passer à l&apos;application</Button>
                {!tf.required && <Button variant="ghost" onClick={(e) => ask(e, "disable")}>Désactiver</Button>}
              </div>
            </div>
          ) : tf.on ? (
            <div className="space-y-3 text-sm">
              {usedCode && <p role="status" className="rounded-lg bg-[var(--color-status-warning-soft)] px-3 py-2 text-[var(--color-status-warning-text)]">Vous venez d&apos;utiliser un code de secours. Si votre téléphone est perdu, choisissez « Changer de téléphone » maintenant.</p>}
              <p>Après votre mot de passe, le CRM demande le code de votre application.</p>
              <p className={few ? "font-medium text-destructive" : "text-muted-foreground"}>
                {tf.codes_left === 0 ? "Il ne vous reste aucun code de secours. Créez-en de nouveaux." : few ? `Il ne vous reste que ${tf.codes_left} code${tf.codes_left > 1 ? "s" : ""} de secours. Créez-en de nouveaux.` : `Il vous reste ${tf.codes_left} codes de secours.`}
              </p>
              <div className="flex flex-wrap gap-2 max-lg:[&>*]:min-h-11">
                <Button variant="outline" onClick={(e) => ask(e, "phone")}>Changer de téléphone</Button>
                <Button variant="outline" onClick={(e) => ask(e, "codes")}>Nouveaux codes de secours</Button>
                {tf.email && <Button variant="ghost" onClick={(e) => ask(e, "email")}>Passer au code par email</Button>}
                {!tf.required && <Button variant="ghost" onClick={(e) => ask(e, "disable")}>Désactiver</Button>}
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <p>Même si quelqu&apos;un trouve votre mot de passe, cette personne n&apos;entre pas sans votre téléphone, ou sans votre boîte email.</p>
              {tf.required && tf.due_at && <p className="text-muted-foreground">Obligatoire pour les administrateurs à partir du {shortDay(tf.due_at)}.</p>}
              <Button className="max-lg:min-h-11" onClick={(e) => ask(e, "activate")}>Activer</Button>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Appareils connectés">
        <ul className="divide-y divide-line text-sm">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="min-w-0"><span className="block font-medium">{d.name}</span><span className="block text-[13px] text-muted-foreground" suppressHydrationWarning>{d.here ? "Connecté maintenant" : when(d.seen_at)}</span></span>
              {d.here ? <Chip tone="money">Cet appareil</Chip> : <Button size="sm" variant="outline" className="max-lg:min-h-11" disabled={pending} aria-label={`Déconnecter ${d.name}, ${when(d.seen_at)}`} onClick={() => signOut(d.id, "Appareil déconnecté")}>Déconnecter</Button>}
            </li>
          ))}
        </ul>
        {others.length > 1 && <Button variant="link" className="mt-2 px-0 max-lg:min-h-11" disabled={pending} onClick={() => signOut(null, "Vos autres appareils sont déconnectés")}>Déconnecter tous les autres appareils</Button>}
      </Panel>

      <Panel title="Mot de passe">
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">Le changer déconnecte vos autres appareils.</p>
          <Button variant="outline" className="max-lg:min-h-11" onClick={(e) => ask(e, "password")}>Changer mon mot de passe</Button>
        </div>
      </Panel>

      {open && windows.includes(open) && <TwoFactorDialog mode={open as TwoFactorMode} to={tf.email} onClose={close} finalFocus={finalFocus} onDone={done} />}
      {open === "disable" && <DisableDialog onClose={close} finalFocus={finalFocus} onDone={done} />}
      {open === "password" && <PasswordDialog onClose={close} finalFocus={finalFocus} onDone={done} />}
    </>
  );
}

type Props = { onClose: () => void; finalFocus: () => HTMLElement | true; onDone: () => void };

function DisableDialog({ onDone, ...props }: Props) {
  const [password, setPassword] = useState("");
  const [checked, setChecked] = useState(false);
  return (
    <FormDialog {...props} open title="Désactiver la double vérification ?" submit="Désactiver" dirty={false}
      check={() => { setChecked(true); return !!password; }}
      save={() => disableTwoFactor(password)}
      onSaved={() => { toast.success("Double vérification désactivée"); onDone(); }}>
      <p className="text-muted-foreground">Votre mot de passe suffira pour entrer.</p>
      <Row label="Votre mot de passe" error={checked && !password ? "Écrivez votre mot de passe pour confirmer." : undefined}>
        {(p) => <PasswordInput {...p} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus />}
      </Row>
    </FormDialog>
  );
}

function PasswordDialog({ onDone, ...props }: Props) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [checked, setChecked] = useState(false);
  const missing = PASSWORD_MIN - next.length;
  return (
    <FormDialog {...props} open title="Changer mon mot de passe" submit="Enregistrer" dirty={!!current || !!next}
      check={() => { setChecked(true); return !!current && missing <= 0; }}
      save={() => changePassword(current, next)}
      onSaved={() => { toast.success("Mot de passe changé. Vos autres appareils sont déconnectés"); onDone(); }}>
      <Row label="Mot de passe actuel" error={checked && !current ? "Écrivez votre mot de passe actuel." : undefined}>
        {(p) => <PasswordInput {...p} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" autoFocus />}
      </Row>
      <Row label={`Nouveau mot de passe, ${PASSWORD_MIN} caractères minimum`} error={checked && missing > 0 ? `Il manque ${missing} caractère${missing > 1 ? "s" : ""}.` : undefined}>
        {(p) => <PasswordInput {...p} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" maxLength={200} />}
      </Row>
    </FormDialog>
  );
}
