"use client";

import { useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { EMAIL, type LoginStep } from "@/lib/account";
import { Alert, H1, LoginSteps } from "@/components/admin/account/login-steps";
import { PasswordInput } from "@/components/admin/account/password-input";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";
import { askNewPassword, startLogin } from "./actions";
import type { LoginPhoto } from "./photos";
import s from "./login.module.css";

type Phase = "idle" | "loading" | "ok";
type Screen = { is: "password" } | { is: "steps"; first: Extract<LoginStep, { step: "code" | "setup" }> } | { is: "forgot" } | { is: "sent" };

const LINK = "min-h-11 cursor-pointer text-sm underline underline-offset-4 outline-none hover:no-underline focus-visible:ring-2 focus-visible:ring-brand-accent disabled:opacity-50";

export function LoginView({ photo }: { photo: LoginPhoto }) {
  const router = useRouter();
  const [screen, setScreen] = useState<Screen>({ is: "password" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<{ text: string; forgot?: boolean } | null>(null);
  const [errorKey, setErrorKey] = useState(0); // restarts the shake on every failed attempt
  const [phase, setPhase] = useState<Phase>("idle");
  const formRef = useRef<HTMLFormElement>(null);

  function fail(text: string, forgot = false) {
    setPhase("idle");
    setError({ text, forgot });
    setErrorKey((k) => k + 1);
  }

  async function enter(ticket: string, to = "/admin") {
    const res = await signIn("credentials", { ticket, redirect: false }).catch(() => undefined);
    if (!res || res.error) return false;
    setPhase("ok");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(() => router.push(to), reduced ? 150 : 750);
    return true;
  }

  function show(next: Screen) {
    setScreen(next);
    setError(null);
    setPhase("idle");
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (phase !== "idle") return;
    setPhase("loading");
    setError(null);
    try {
      const res = await startLogin(email, password);
      if (res.step === "error") return fail(res.locked ? `Trop d'essais. Réessayez dans ${res.locked} minute${res.locked > 1 ? "s" : ""}, ou choisissez un nouveau mot de passe.` : res.message, !!res.locked);
      if (res.step !== "done") {
        setPassword("");
        return show({ is: "steps", first: res });
      }
      if (!(await enter(res.ticket))) fail("La connexion n'a pas abouti. Recommencez.");
    } catch {
      fail("Le CRM ne répond pas. Réessayez dans quelques minutes.");
    }
  }

  async function onForgot(e: React.FormEvent) {
    e.preventDefault();
    if (phase !== "idle") return;
    const typed = email.trim();
    if (!EMAIL.test(typed)) return fail(typed ? "Cette adresse semble incomplète." : "Écrivez votre email.");
    setPhase("loading");
    setError(null);
    const { sent } = await askNewPassword(typed).catch(() => ({ sent: false }));
    if (sent) show({ is: "sent" });
    else fail("Le CRM ne répond pas. Réessayez dans quelques minutes.");
  }

  const busy = phase !== "idle";
  // Once only: after a refusal the fields must not fade in again under the message.
  const entrance = errorKey === 0 ? s.enter : undefined;

  return (
    <div className={cn("grid min-h-dvh bg-background lg:grid-cols-[1.3fr_1fr]", phase === "ok" && s.leaving)}>
      {/* Photo pane: desktop only, so phones never download the picture. */}
      <aside className="relative hidden overflow-hidden bg-foreground lg:block" aria-label={`${photo.place}, ${photo.country}`}>
        <Image
          src={photo.src}
          alt=""
          fill
          sizes="60vw"
          className={cn("object-cover", s.photo)}
          style={{ objectPosition: photo.position }}
        />
        <div className="absolute inset-0 bg-[linear-gradient(to_top,rgb(0_0_0/0.72),rgb(0_0_0/0)_55%),linear-gradient(to_bottom,rgb(0_0_0/0.45),rgb(0_0_0/0)_22%)]" aria-hidden />

        <Image src="/logo-white.png" alt="" width={56} height={56} className="absolute top-8 left-10 size-14 object-contain" priority />

        <div className="absolute inset-x-10 bottom-10 text-white">
          <h2 className="font-display text-[clamp(3rem,7vw,6.5rem)] leading-[0.95] font-medium">
            {photo.place.split(" ").map((w, i) => (
              <span key={w + i} className={s.mask}>
                <span className={s["rise-line"]} style={{ "--i": i } as React.CSSProperties}>{w}</span>
              </span>
            ))}
          </h2>
          <div className="mt-4 flex items-center gap-4">
            <span className={cn("block h-[2px] w-16 bg-mark", s.rule)} aria-hidden />
            <span className="text-sm font-medium tracking-[0.14em] text-white/85 uppercase">{photo.country}</span>
          </div>
        </div>
      </aside>

      {/* Form pane */}
      <main className="flex items-center justify-center px-6 py-12 sm:px-10">
        {screen.is === "steps" ? (
          <div className="w-full max-w-[24rem]">
            <LoginSteps first={screen.first} enter={enter} restart={(why) => { show({ is: "password" }); if (why) fail(why); }} />
          </div>
        ) : screen.is === "forgot" ? (
          <form key={errorKey} onSubmit={onForgot} noValidate className={cn("w-full max-w-[22rem] space-y-5", errorKey > 0 && s.shake)}>
            <div>
              <h1 className={H1}>Mot de passe oublié</h1>
              <p className="mt-2 text-[15px] text-muted-foreground">Nous vous envoyons un lien pour en choisir un nouveau.</p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="forgot-email" className="text-[13px] font-medium">Email</label>
              <Input id="forgot-email" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} autoComplete="email" autoFocus disabled={busy} aria-invalid={!!error} className="h-11 text-base" />
            </div>
            <Alert>{error?.text}</Alert>
            <Button type="submit" disabled={busy} className="h-11 w-full">{busy ? "Un instant…" : "Recevoir le lien"}</Button>
            <button type="button" className={LINK} disabled={busy} onClick={() => show({ is: "password" })}>Revenir à la connexion</button>
          </form>
        ) : screen.is === "sent" ? (
          <div className="w-full max-w-[22rem] space-y-5">
            <h1 className={H1} tabIndex={-1} ref={(h) => h?.focus()}>Regardez vos emails</h1>
            <p className="text-[15px] text-muted-foreground">Si <strong className="break-all text-foreground">{email.trim()}</strong> a un accès au CRM, un lien vient de partir. Il ne sert qu&apos;une fois.</p>
            <p className="text-[15px] text-muted-foreground">Rien reçu après quelques minutes ? Regardez dans les indésirables, ou vérifiez l&apos;adresse.</p>
            <Button type="button" variant="outline" className="h-11 w-full" onClick={() => show({ is: "forgot" })}>Changer d&apos;adresse ou renvoyer</Button>
            <button type="button" className={LINK} onClick={() => show({ is: "password" })}>Revenir à la connexion</button>
          </div>
        ) : (
        <form
          key={errorKey}
          ref={formRef}
          onSubmit={onSubmit}
          noValidate={false}
          className={cn("w-full max-w-[22rem] space-y-6", errorKey > 0 && s.shake)}
        >
          <Image
            src="/logo.png"
            alt="Globale Explore Tours"
            width={48}
            height={48}
            priority
            className={cn("size-12 object-contain lg:hidden", entrance)}
            style={{ "--i": 0 } as React.CSSProperties}
          />

          <div className={entrance} style={{ "--i": 1 } as React.CSSProperties}>
            <h1 className="font-display text-[2.5rem] leading-none font-medium">Connexion</h1>
            <p className="mt-3 text-[15px] text-muted-foreground">Le CRM et la console du site web, au même endroit.</p>
          </div>

          <div className={cn("space-y-1.5", entrance)} style={{ "--i": 2 } as React.CSSProperties}>
            <label htmlFor="email" className="text-[13px] font-medium">Email</label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              autoFocus={!email}
              required
              disabled={busy}
              className="h-11 text-base"
            />
          </div>

          <div className={cn("space-y-1.5", entrance)} style={{ "--i": 3 } as React.CSSProperties}>
            <label htmlFor="password" className="text-[13px] font-medium">Mot de passe</label>
            <PasswordInput
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              autoFocus={!!email} // the form restarts after a refusal: the password is what to type again
              required
              disabled={busy}
              className="h-11 text-base"
            />
          </div>

          <Alert>
            {error && <>{error.text}{error.forgot && <> <button type="button" className="min-h-11 cursor-pointer font-medium underline underline-offset-4" onClick={() => show({ is: "forgot" })}>Mot de passe oublié</button></>}</>}
          </Alert>

          <div className={entrance} style={{ "--i": 4 } as React.CSSProperties}>
            <Button type="submit" disabled={busy} className="h-11 w-full justify-center" aria-live="polite">
              {phase === "idle" && (
                <>
                  Se connecter
                  <ArrowRight className={cn("size-4", s.arrow)} strokeWidth={1.6} />
                </>
              )}
              {phase === "loading" && (
                <>
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> Connexion…
                </>
              )}
              {phase === "ok" && (
                <>
                  <Check className="size-4" strokeWidth={2} /> Bienvenue
                </>
              )}
            </Button>
            <button type="button" className={cn(LINK, "mt-3")} disabled={busy} onClick={() => show({ is: "forgot" })}>Mot de passe oublié ?</button>
            <p className="mt-3 text-center text-xs text-muted-foreground">
              Accès réservé à l&apos;équipe Globale Explore Tours.
            </p>
          </div>
        </form>
        )}
      </main>
    </div>
  );
}
