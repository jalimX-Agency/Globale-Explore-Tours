"use client";

import { useState } from "react";
import { daysLeft, type LoginProblem, type LoginStep } from "@/lib/account";
import { activate, emailCode, postpone, sendCode } from "@/app/admin/login/actions";
import { Button } from "@/components/admin/ui/button";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { Input } from "@/components/admin/ui/input";
import { Toaster } from "@/components/admin/ui/sonner";
import { CodeInput, RecoveryCodes, ResendCode, SetupSteps, WayChoice, type Way } from "./two-factor-parts";

const LINK = "min-h-11 cursor-pointer text-sm underline underline-offset-4 outline-none hover:no-underline focus-visible:ring-2 focus-visible:ring-brand-accent disabled:opacity-50";
export const H1 = "font-display text-[2rem] leading-tight font-medium outline-none";

export function Alert({ id, children }: { id?: string; children: React.ReactNode }) {
  return children ? <p id={id} role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{children}</p> : null;
}

/** What follows a right password: the code, or turning the two-factor check on. */
export function LoginSteps({ first, enter, restart }: {
  first: Extract<LoginStep, { step: "code" | "setup" }>;
  /** Opens the session, then the page. False when the ticket was refused. */
  enter: (ticket: string, to?: string) => Promise<boolean>;
  restart: (why?: string) => void;
}) {
  const [codes, setCodes] = useState<{ ticket: string; list: string[] } | null>(null);
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState("");
  const [trust, setTrust] = useState(false);
  const [kept, setKept] = useState(false);
  const byEmail = first.step === "code" && first.by === "email";
  const [way, setWay] = useState<Way>("app");
  /** Turning it on: the choice is made. `mail`: whether the first code left. */
  const [chosen, setChosen] = useState<{ mail?: boolean } | null>(first.step === "setup" && !first.to ? {} : null);
  const [left, setLeft] = useState(false);
  const [error, setError] = useState((first.step === "code" && first.problem) || "");
  const [busy, setBusy] = useState(false);

  async function go(work: () => Promise<LoginStep | LoginProblem>, to?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    let res: LoginStep | LoginProblem;
    try {
      res = await work();
    } catch {
      res = { step: "error", message: "Le CRM ne répond pas. Réessayez dans un instant." };
    }
    if (res.step === "error") {
      if (res.restart) return restart(res.message);
      setBusy(false);
      return setError(res.message);
    }
    if (res.step === "done" && res.codes) {
      setCodes({ ticket: res.ticket, list: res.codes });
      return setBusy(false);
    }
    if (!(await enter(res.ticket, to))) restart("La connexion n'a pas abouti. Recommencez.");
  }

  const submit = (work: () => void) => (e: React.FormEvent) => { e.preventDefault(); work(); };
  const send = (value: string) => {
    if (!value.trim()) return setError(backup ? "Écrivez un de vos codes de secours." : byEmail ? "Écrivez les 6 chiffres reçus par email." : "Écrivez les 6 chiffres de votre application.");
    if (!backup && value.length < 6) return setError("Il faut les 6 chiffres.");
    // After a recovery code, the profile shows how many are left and how to change phone.
    return go(() => sendCode(first.ticket, value, trust && !backup, byEmail), backup ? "/admin/profil?secours=1#verification" : undefined);
  };
  const wait = "Un instant…";
  /** A new code empties the field: the one typed there no longer works. */
  const mailed = (res: { error?: string; restart?: boolean }) => {
    if (res.restart) return restart(res.error);
    setError(res.error ?? "");
    if (!res.error) setCode("");
  };
  const spam = <p className="text-[13px] text-muted-foreground">Regardez aussi dans les indésirables. Toujours rien ? Un administrateur peut vérifier votre adresse, ou réinitialiser votre double vérification, dans Réglages, Équipe et accès.</p>;

  async function choose() {
    if (busy) return;
    setError("");
    if (way === "app") return setChosen({});
    if (left) return setChosen({ mail: true }); // back from the other way: the code already sent still works
    setBusy(true);
    const res = await emailCode(first.ticket).catch(() => ({ error: "Le CRM ne répond pas. Réessayez dans un instant." }));
    setBusy(false);
    mailed(res);
    setChosen({ mail: !res.error });
    setLeft(!res.error);
  }

  if (codes) {
    return (
      <form className="space-y-5" onSubmit={submit(() => (kept ? go(async () => ({ step: "done", ticket: codes.ticket })) : setError("Gardez vos codes, puis cochez la case.")))}>
        <div>
          <p className="eyebrow">Étape 2 sur 2</p>
          <h1 className={H1} tabIndex={-1} ref={(h) => h?.focus()}>Codes de secours</h1>
        </div>
        <RecoveryCodes codes={codes.list} kept={kept} onKept={(on) => { setKept(on); setError(""); }} invalid={!!error} />
        <Alert>{error}</Alert>
        <Button type="submit" disabled={busy} className="h-11 w-full">{busy ? wait : "Entrer dans le CRM"}</Button>
        <Toaster richColors position="top-center" />
      </form>
    );
  }

  if (first.step === "setup") {
    const days = first.later && daysLeft(first.later);
    const out = days
      ? <button type="button" className={LINK} disabled={busy} onClick={() => go(() => postpone(first.ticket))}>Plus tard, encore {days} jour{days > 1 ? "s" : ""}</button>
      : <button type="button" className={LINK} disabled={busy} onClick={() => restart()}>Revenir</button>;
    const other = <button type="button" className={LINK} disabled={busy} onClick={() => { setChosen(null); setCode(""); setError(""); }}>Choisir une autre façon</button>;
    if (!chosen) {
      return (
        <form key="choix" className="space-y-5" onSubmit={submit(choose)}>
          <div>
            <h1 className={H1} tabIndex={-1} ref={(h) => { if (h && !h.dataset.seen) { h.dataset.seen = "1"; h.focus(); } }}>Protégez votre accès</h1>
            <p className="mt-2 text-[15px] text-muted-foreground">Le CRM contient des passeports et des paiements. Comment voulez-vous confirmer vos connexions ?</p>
          </div>
          <WayChoice value={way} onChange={setWay} to={first.to!} disabled={busy} />
          <Alert>{error}</Alert>
          <Button type="submit" disabled={busy} className="h-11 w-full">{busy ? wait : "Continuer"}</Button>
          {out}
        </form>
      );
    }
    if (chosen.mail !== undefined) {
      return (
        <form key="email" className="space-y-5" noValidate onSubmit={submit(() => (code.length < 6 ? setError("Écrivez les 6 chiffres reçus par email.") : go(() => activate(first.ticket, code, "email"))))}>
          <div>
            <h1 className={H1}>Votre code</h1>
            <p className="mt-2 text-[15px] text-muted-foreground">{chosen.mail ? "Nous avons envoyé 6 chiffres à" : "Le code doit arriver à"} <strong className="break-words text-foreground">{first.to}</strong>. Ils marchent 10 minutes.</p>
          </div>
          <CodeInput value={code} onChange={(c) => { setCode(c); setError(""); }} error={!!error} disabled={busy} autoFocus />
          <Alert>{error}</Alert>
          <Button type="submit" disabled={busy} className="h-11 w-full">{busy ? wait : "Activer"}</Button>
          <ResendCode send={() => emailCode(first.ticket)} onResult={mailed} disabled={busy} />
          {spam}
          {other}
        </form>
      );
    }
    return (
      <form className="space-y-5" noValidate onSubmit={submit(() => (code.length < 6 ? setError("Écrivez les 6 chiffres de votre application.") : go(() => activate(first.ticket, code))))}>
        <div>
          <p className="eyebrow">Étape 1 sur 2</p>
          <h1 className={H1} tabIndex={-1} ref={(h) => { if (h && !h.dataset.seen) { h.dataset.seen = "1"; h.focus(); } }}>Votre application</h1>
          <p className="mt-2 text-[15px] text-muted-foreground">Elle affichera un nouveau code à chaque connexion.</p>
        </div>
        <SetupSteps setup={first} />
        <CodeInput value={code} onChange={(c) => { setCode(c); setError(""); }} error={!!error} disabled={busy} />
        <Alert>{error}</Alert>
        <Button type="submit" disabled={busy} className="h-11 w-full">{busy ? wait : "Activer"}</Button>
        {first.to ? other : out}
        <Toaster richColors position="top-center" />
      </form>
    );
  }

  return (
    <form key={backup ? "backup" : "code"} className="space-y-5" noValidate onSubmit={submit(() => send(code))}>
      <div>
        <h1 className={H1}>{backup ? "Code de secours" : "Votre code"}</h1>
        <p className="mt-2 text-[15px] text-muted-foreground">
          {byEmail ? <>{first.problem ? "Le code doit arriver à" : "Nous avons envoyé 6 chiffres à"} <strong className="break-words text-foreground">{first.to}</strong>. Ils marchent 10 minutes.</>
            : backup ? "Écrivez un des codes que vous avez gardés le jour de l'activation." : "Ouvrez votre application de codes et écrivez les 6 chiffres affichés pour Globale Explore Tours."}
        </p>
      </div>
      {backup ? (
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium">Code de secours</span>
          <Input value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(""); }} autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12} placeholder="7K4M-2QXD" disabled={busy} aria-invalid={!!error} className="h-12 text-center font-mono text-lg" />
        </label>
      ) : (
        <>
          <CodeInput value={code} onChange={(c) => { setCode(c); setError(""); }} onComplete={send} error={!!error} disabled={busy} autoFocus />
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
            <Checkbox checked={trust} onCheckedChange={(on) => setTrust(on === true)} className="mt-0.5" />
            <span>Ne plus demander sur cet appareil pendant 30 jours<span className="block text-[13px] text-muted-foreground">Pas sur un ordinateur partagé</span></span>
          </label>
        </>
      )}
      <Alert>{error}</Alert>
      <Button type="submit" disabled={busy} className="h-11 w-full">{busy ? wait : "Continuer"}</Button>
      {byEmail && <><ResendCode send={() => emailCode(first.ticket)} onResult={mailed} disabled={busy} />{spam}</>}
      {backup && (
        <div className="rounded-lg border border-line bg-sunken p-4 text-sm">
          <p className="font-medium">Plus de codes non plus ?</p>
          <p className="mt-1 text-muted-foreground">Demandez à un administrateur d&apos;ouvrir Réglages, Équipe et accès, puis votre nom : il peut réinitialiser votre double vérification.</p>
        </div>
      )}
      <div className="flex flex-wrap justify-between gap-x-4">
        {!byEmail && <button type="button" className={LINK} disabled={busy} onClick={() => { setBackup(!backup); setCode(""); setError(""); }}>{backup ? "J'ai retrouvé mon téléphone" : "Je n'ai pas mon téléphone"}</button>}
        <button type="button" className={LINK} disabled={busy} onClick={() => restart()}>Revenir</button>
      </div>
    </form>
  );
}
