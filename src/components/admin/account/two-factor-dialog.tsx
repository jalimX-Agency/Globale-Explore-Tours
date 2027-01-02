"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import type { TwoFactorSetup } from "@/lib/account";
import type { FormState } from "@/app/admin/(crm)/crm/actions";
import { emailCode } from "@/app/admin/login/actions";
import { confirmTwoFactor, newRecoveryCodes, prepareEmailCode, prepareTwoFactor } from "@/app/admin/(crm)/profil/actions";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { Problem } from "../crm/quote/quote-parts";
import { PasswordInput } from "./password-input";
import { CodeInput, RecoveryCodes, ResendCode, SetupSteps, WayChoice, type Way } from "./two-factor-parts";

/** `activate`: the first time. `phone`: another phone. `codes`: new recovery codes. `app`, `email`: the other way to confirm.
 * All but the first start with the password. */
export type TwoFactorMode = "activate" | "phone" | "codes" | "app" | "email";

const TITLES: Record<TwoFactorMode, string> = { activate: "Activer la double vérification", phone: "Changer de téléphone", codes: "Créer de nouveaux codes de secours", app: "Passer à l'application", email: "Passer au code par email" };
const WHY: Record<Exclude<TwoFactorMode, "activate">, string> = {
  phone: "Votre ancien téléphone marche jusqu'à la fin de cette étape.",
  codes: "Les anciens codes ne marcheront plus.",
  app: "Le code par email marche jusqu'à la fin de cette étape.",
  email: "C'est moins sûr que l'application : qui ouvre votre boîte email peut recevoir le code. Vos codes de secours ne serviront plus.",
};

export function TwoFactorDialog({ mode, to, onClose, onDone, finalFocus }: { mode: TwoFactorMode; /** Where a code by email goes; missing while an older CRM is deployed. */ to?: string; onClose: () => void; onDone: () => void; finalFocus: () => HTMLElement | true }) {
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [way, setWay] = useState<Way>("app");
  const [mail, setMail] = useState<{ ticket: string; to: string; problem?: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  const [kept, setKept] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const asked = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  function run<R extends FormState>(work: () => Promise<R>, then: (res: R) => void) {
    setError(null);
    start(async () => {
      try {
        const res = await work();
        if (res.ok) then(res);
        else setError(res.error ?? "Réessayez.");
      } catch (e) {
        unstable_rethrow(e);
        setError("Le CRM n'a pas répondu. Réessayez.");
      }
    });
  }
  const prepare = (pass: string | null) => run(() => prepareTwoFactor(pass), (r) => setSetup(r.setup!));

  const write = (pass: string | null) => run(() => prepareEmailCode(pass), (r) => { setMail(r.mail!); setError(r.mail!.problem ?? null); });

  useEffect(() => {
    if (mode !== "activate" || to || asked.current) return;
    asked.current = true;
    prepare(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stage = codes ? "codes" : setup ? "setup" : mail ? "mail" : mode !== "activate" ? "password" : to ? "way" : "wait";
  // Each stage starts at its top, with the keyboard where the typing happens.
  useEffect(() => {
    form.current?.parentElement?.scrollTo(0, 0);
    if (window.matchMedia("(min-width: 1024px)").matches) form.current?.querySelector<HTMLInputElement>("input:not([type=checkbox]):not([type=radio])")?.focus({ preventScroll: true });
  }, [stage]);

  function close() {
    if (pending) return;
    if (!codes) return onClose();
    if (!kept) return setError("Gardez vos codes, puis cochez la case.");
    toast.success(mode === "codes" ? "Nouveaux codes créés. Les anciens ne marchent plus." : "Double vérification active");
    onDone();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (stage === "codes") return close();
    if (stage === "wait") return prepare(null);
    if (stage === "way") return way === "app" ? prepare(null) : write(null);
    if (stage === "mail") {
      if (code.length < 6) return setError("Écrivez les 6 chiffres reçus par email.");
      return run(() => confirmTwoFactor(code, mail!.ticket), () => { toast.success("Double vérification active, par email"); onDone(); });
    }
    if (stage === "setup") {
      if (code.length < 6) return setError("Écrivez les 6 chiffres de votre application.");
      return run(() => confirmTwoFactor(code), (r) => setCodes(r.codes!));
    }
    if (!password) return setError("Écrivez votre mot de passe pour confirmer.");
    if (mode === "codes") return run(() => newRecoveryCodes(password), (r) => setCodes(r.codes!));
    return mode === "email" ? write(password) : prepare(password);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent finalFocus={finalFocus} showCloseButton={stage !== "codes"} className={cn(phoneSheet, TOUCH, "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-md")}>
        <form ref={form} noValidate onSubmit={submit} className="grid gap-4">
          <DialogTitle className="pr-10">{stage === "codes" ? "Vos codes de secours" : TITLES[mode]}</DialogTitle>
          {stage === "password" && (
            <>
              <p className="text-muted-foreground">{WHY[mode as keyof typeof WHY]}</p>
              <label className="space-y-1.5">
                <span className="text-[13px] font-medium">Votre mot de passe</span>
                <PasswordInput value={password} onChange={(e) => { setPassword(e.target.value); setError(null); }} autoComplete="current-password" autoFocus disabled={pending} aria-invalid={!!error} />
              </label>
            </>
          )}
          {stage === "wait" && !error && <p role="status" className="py-6 text-center text-muted-foreground">Un instant…</p>}
          {stage === "way" && (
            <>
              <p className="text-muted-foreground">Comment voulez-vous confirmer vos connexions ?</p>
              <WayChoice value={way} onChange={(w) => { setWay(w); setError(null); }} to={to!} disabled={pending} />
            </>
          )}
          {stage === "mail" && (
            <>
              <p className="text-muted-foreground">{mail!.problem ? "Le code doit arriver à" : "Nous avons envoyé 6 chiffres à"} <strong className="break-words text-foreground">{mail!.to}</strong>. Ils marchent 10 minutes. Regardez aussi dans les indésirables.</p>
              <CodeInput value={code} onChange={(c) => { setCode(c); setError(null); }} error={!!error} disabled={pending} />
              <ResendCode send={() => emailCode(mail!.ticket)} onResult={(res) => { setError(res.error ?? null); if (!res.error) setCode(""); }} disabled={pending} />
            </>
          )}
          {stage === "setup" && (
            <>
              <SetupSteps setup={setup!} />
              <CodeInput value={code} onChange={(c) => { setCode(c); setError(null); }} error={!!error} disabled={pending} />
            </>
          )}
          {stage === "codes" && <RecoveryCodes codes={codes!} kept={kept} onKept={(on) => { setKept(on); setError(null); }} invalid={!!error} />}
          <Problem>{error}</Problem>
          <DialogFooter className="sticky -bottom-5 z-10 bg-card max-sm:flex-row max-sm:[&>button]:flex-1">
            {stage !== "codes" && <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Annuler</Button>}
            {(stage !== "wait" || error) && (
              <Button type="submit" disabled={pending}>
                {pending ? "Un instant…" : { codes: "Terminé", setup: "Vérifier", mail: "Vérifier", way: "Continuer", wait: "Réessayer", password: mode === "codes" ? "Créer" : "Continuer" }[stage]}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
