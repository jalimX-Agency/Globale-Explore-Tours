"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import type { TwoFactorSetup } from "@/lib/account";
import type { FormState } from "@/app/admin/(crm)/crm/actions";
import { confirmTwoFactor, newRecoveryCodes, prepareTwoFactor } from "@/app/admin/(crm)/profil/actions";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { Problem } from "../crm/quote/quote-parts";
import { PasswordInput } from "./password-input";
import { CodeInput, RecoveryCodes, SetupSteps } from "./two-factor-parts";

/** `activate`: the first time. `phone`: another phone. `codes`: new recovery codes. The last two start with the password. */
export type TwoFactorMode = "activate" | "phone" | "codes";

const TITLES: Record<TwoFactorMode, string> = { activate: "Activer la double vérification", phone: "Changer de téléphone", codes: "Créer de nouveaux codes de secours" };

export function TwoFactorDialog({ mode, onClose, onDone, finalFocus }: { mode: TwoFactorMode; onClose: () => void; onDone: () => void; finalFocus: () => HTMLElement | true }) {
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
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

  useEffect(() => {
    if (mode !== "activate" || asked.current) return;
    asked.current = true;
    prepare(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stage = codes ? "codes" : setup ? "setup" : mode === "activate" ? "wait" : "password";
  // Each stage starts at its top, with the keyboard where the typing happens.
  useEffect(() => {
    form.current?.parentElement?.scrollTo(0, 0);
    if (window.matchMedia("(min-width: 1024px)").matches) form.current?.querySelector<HTMLInputElement>("input:not([type=checkbox])")?.focus({ preventScroll: true });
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
    if (stage === "setup") {
      if (code.length < 6) return setError("Écrivez les 6 chiffres de votre application.");
      return run(() => confirmTwoFactor(code), (r) => setCodes(r.codes!));
    }
    if (!password) return setError("Écrivez votre mot de passe pour confirmer.");
    if (mode === "codes") return run(() => newRecoveryCodes(password), (r) => setCodes(r.codes!));
    prepare(password);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent finalFocus={finalFocus} showCloseButton={stage !== "codes"} className={cn(phoneSheet, TOUCH, "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-md")}>
        <form ref={form} noValidate onSubmit={submit} className="grid gap-4">
          <DialogTitle className="pr-10">{stage === "codes" ? "Vos codes de secours" : TITLES[mode]}</DialogTitle>
          {stage === "password" && (
            <>
              <p className="text-muted-foreground">{mode === "phone" ? "Votre ancien téléphone marche jusqu'à la fin de cette étape." : "Les anciens codes ne marcheront plus."}</p>
              <label className="space-y-1.5">
                <span className="text-[13px] font-medium">Votre mot de passe</span>
                <PasswordInput value={password} onChange={(e) => { setPassword(e.target.value); setError(null); }} autoComplete="current-password" autoFocus disabled={pending} aria-invalid={!!error} />
              </label>
            </>
          )}
          {stage === "wait" && !error && <p role="status" className="py-6 text-center text-muted-foreground">Un instant…</p>}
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
                {pending ? "Un instant…" : { codes: "Terminé", setup: "Vérifier", wait: "Réessayer", password: mode === "codes" ? "Créer" : "Continuer" }[stage]}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
