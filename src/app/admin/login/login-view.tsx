"use client";

import { useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { ArrowRight, Check, Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";
import type { LoginPhoto } from "./photos";
import s from "./login.module.css";

type Phase = "idle" | "loading" | "ok";

export function LoginView({ photo }: { photo: LoginPhoto }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState("");
  const [errorKey, setErrorKey] = useState(0); // restarts the shake on every failed attempt
  const [phase, setPhase] = useState<Phase>("idle");
  const formRef = useRef<HTMLFormElement>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (phase !== "idle") return;
    setPhase("loading");
    setError("");
    const res = await signIn("credentials", { email, password, redirect: false });
    if (res?.error) {
      setPhase("idle");
      setError("Identifiants incorrects.");
      setErrorKey((k) => k + 1);
      return;
    }
    setPhase("ok");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(() => router.push("/admin"), reduced ? 150 : 750);
  }

  const busy = phase !== "idle";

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
            className={cn("size-12 object-contain lg:hidden", s.enter)}
            style={{ "--i": 0 } as React.CSSProperties}
          />

          <div className={s.enter} style={{ "--i": 1 } as React.CSSProperties}>
            <h1 className="font-display text-[2.5rem] leading-none font-medium">Connexion</h1>
            <p className="mt-3 text-[15px] text-muted-foreground">Le CRM et la console du site web, au même endroit.</p>
          </div>

          <div className={cn("space-y-1.5", s.enter)} style={{ "--i": 2 } as React.CSSProperties}>
            <label htmlFor="email" className="text-[13px] font-medium">Email</label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              autoFocus
              required
              disabled={busy}
              className="h-11 text-[15px]"
            />
          </div>

          <div className={cn("space-y-1.5", s.enter)} style={{ "--i": 3 } as React.CSSProperties}>
            <label htmlFor="password" className="text-[13px] font-medium">Mot de passe</label>
            <div className="relative">
              <Input
                id="password"
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                onBlur={() => setCapsLock(false)}
                autoComplete="current-password"
                required
                disabled={busy}
                aria-describedby={capsLock ? "caps-hint" : undefined}
                className="h-11 pr-11 text-[15px]"
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                aria-pressed={show}
                className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                {show ? <EyeOff className="size-4" strokeWidth={1.5} /> : <Eye className="size-4" strokeWidth={1.5} />}
              </button>
            </div>
            {capsLock && (
              <p id="caps-hint" className="text-xs text-muted-foreground">
                Verrouillage majuscules activé.
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <div className={s.enter} style={{ "--i": 4 } as React.CSSProperties}>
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
            <p className="mt-6 text-center text-xs text-muted-foreground">
              Accès réservé à l&apos;équipe Globale Explore Tours.
            </p>
          </div>
        </form>
      </main>
    </div>
  );
}
