"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { PASSWORD_MIN as MIN } from "@/lib/account";
import { startLogin } from "@/app/admin/login/actions";
import { H1, LoginSteps } from "@/components/admin/account/login-steps";
import { PasswordInput } from "@/components/admin/account/password-input";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";
import { choosePassword, findAccess, type AccessAnswer } from "./actions";

const onHash = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};


export function AccessForm() {
  const token = useSyncExternalStore(onHash, () => window.location.hash.slice(1), () => null);
  const [found, setFound] = useState<AccessAnswer | null>(null);
  const [password, setPassword] = useState("");
  const [first, setFirst] = useState<Parameters<typeof LoginSteps>[0]["first"] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (token === null) return;
    let live = true;
    findAccess(token).then((a) => live && setFound(a), () => live && setFound({ error: "down" }));
    return () => { live = false; };
  }, [token, tries]);

  // A full load: the new session must be read everywhere, and the link must leave the history.
  const leave = (to: string) => window.location.replace(to);
  async function enter(ticket: string, to = "/admin/crm") {
    const res = await signIn("credentials", { ticket, redirect: false }).catch(() => undefined);
    if (!res || res.error) return false;
    leave(to);
    return true;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !token) return;
    if (password.length < MIN) return setError(`Il faut au moins ${MIN} caractères : il en manque ${MIN - password.length}.`);
    setBusy(true);
    setError("");
    try {
      const res = await choosePassword(token, password);
      if (res.error !== undefined) {
        setBusy(false);
        if (res.error === "gone") return setFound(res);
        return setError(res.error === "down" ? "Le CRM n'a pas répondu. Réessayez dans un instant." : res.error);
      }
      // The password is saved from here on: whatever happens next, the login page takes over.
      const login = await startLogin(res.email, password).catch(() => null);
      if (login?.step === "code" || login?.step === "setup") return setFirst(login);
      if (login?.step !== "done" || !(await enter(login.ticket))) leave("/admin/login");
    } catch {
      setBusy(false);
      setError("Le CRM n'a pas répondu. Réessayez dans un instant.");
    }
  }

  if (first) return <LoginSteps first={first} enter={enter} restart={() => leave("/admin/login")} />;
  if (!found) return <p role="status" className="text-muted-foreground">Un instant…</p>;
  if (found.error === "down") {
    return (
      <div role="alert" className="space-y-4">
        <h1 className={H1}>Le CRM ne répond pas</h1>
        <p className="text-muted-foreground">Votre lien reste valable. Réessayez dans un moment.</p>
        <Button className="h-11 w-full" onClick={() => { setFound(null); setTries((n) => n + 1); }}>Réessayer</Button>
      </div>
    );
  }
  if (found.error !== undefined) {
    return (
      <div role="alert" className="space-y-4">
        <h1 className={H1}>Ce lien n&apos;est plus valable</h1>
        <p className="text-muted-foreground">Il a déjà servi, ou il est trop ancien. Pour en recevoir un nouveau, choisissez « Mot de passe oublié » sur la page de connexion.</p>
        <Link href="/admin/login" className={cn(buttonVariants(), "h-11 w-full")}>Se connecter</Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div>
        <h1 className={H1}>Bonjour {found.name}</h1>
        <p className="mt-2 text-[15px] text-muted-foreground">Choisissez votre mot de passe pour le CRM.</p>
      </div>
      <label className="block space-y-1.5">
        <span className="text-[13px] font-medium">Votre email de connexion</span>
        <Input type="email" name="username" autoComplete="username" value={found.email} readOnly className="h-11 bg-sunken text-base" />
      </label>
      <label className="block space-y-1.5">
        <span className="text-[13px] font-medium">Mot de passe, {MIN} caractères minimum</span>
        <PasswordInput autoComplete="new-password" autoFocus required maxLength={200} value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} disabled={busy} aria-invalid={!!error} aria-describedby={error ? "acces-erreur" : undefined} className="h-11 text-base" />
      </label>
      <p className="text-[13px] text-muted-foreground">Une phrase courte est facile à retenir.</p>
      {error && <p id="acces-erreur" role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy} className="h-11 w-full">{busy ? "Un instant…" : "Enregistrer et entrer"}</Button>
    </form>
  );
}
