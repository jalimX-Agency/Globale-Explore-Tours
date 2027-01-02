"use server";

import { cookies } from "next/headers";
import { after } from "next/server";
import type { CodeSent, LoginProblem, LoginStep } from "@/lib/account";
import { askCrm } from "@/lib/crm-intake";
import { visitorHeaders } from "@/lib/crm";
import { mailCode } from "@/lib/login-code";
import { sendAccessEmail, type Invite } from "@/lib/email";
import { withQr } from "@/lib/qr";

// The steps between a password and a session. Nothing here signs anyone in: the last ticket does, in lib/auth.ts.

const TRUSTED = "crm-appareil";
const DOWN: LoginProblem = { step: "error", message: "Le CRM ne répond pas. Votre mot de passe n'est pas en cause : réessayez dans quelques minutes." };

type Answer = { step?: LoginStep["step"]; ticket?: string; by?: "email"; trusted?: string; message?: string; left?: number; minutes?: number };

async function ask(path: string, body: Record<string, unknown>): Promise<{ status: number; data: Answer } | null> {
  const base = process.env.CRM_API_URL;
  if (!base) return null;
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/api/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", ...(await visitorHeaders()) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    return { status: res.status, data: (await res.json()) as Answer };
  } catch (e) {
    console.error(`CRM login ${path} unreachable`, e instanceof Error ? e.message : e);
    return null;
  }
}

export async function startLogin(email: string, password: string): Promise<LoginStep | LoginProblem> {
  const trusted = (await cookies()).get(TRUSTED)?.value;
  const res = await ask("login", { email: String(email).trim(), password, trusted });
  if (!res) return DOWN;
  const { status, data } = res;
  if (status === 429) return { step: "error", message: "Trop d'essais.", locked: data.minutes ?? 15 };
  if (status === 401 || status === 422) {
    const left = data.left ?? 5;
    return { step: "error", message: `Email ou mot de passe incorrect.${left <= 2 ? ` Encore ${left} essai${left > 1 ? "s" : ""} avant une pause de 15 minutes.` : ""}` };
  }
  if (status !== 200 || !data.step) return DOWN;
  if (data.step === "code" && data.by === "email") return { ...data, problem: (await mailCode(data.ticket!)).error } as LoginStep;
  return (data.step === "setup" ? withQr(data as { uri: string }) : data) as LoginStep;
}

/** Any later step: the CRM's own words when it refuses, and back to the password when the ticket is over. */
async function next(path: string, body: Record<string, unknown>, wrong?: string): Promise<LoginStep | LoginProblem> {
  const res = await ask(path, body);
  if (!res || res.status >= 500) return { step: "error", message: "Le CRM ne répond pas. Réessayez dans un instant." };
  const { status, data } = res;
  if (status === 410) return { step: "error", message: "La connexion a pris trop de temps. Recommencez.", restart: true };
  if (status !== 200) return { step: "error", message: status === 422 && wrong ? wrong : (data.message ?? "Réessayez.") };
  if (data.trusted) {
    (await cookies()).set(TRUSTED, data.trusted, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/admin", maxAge: 30 * 86_400 });
  }
  return data as LoginStep;
}

const WRONG_EMAIL_CODE = "Ce code ne marche pas. Prenez celui du dernier email reçu : il marche 10 minutes.";

/** Another code by email, or the first one for whoever has just chosen email. */
export async function emailCode(ticket: string): Promise<CodeSent> {
  return mailCode(ticket);
}

export async function sendCode(ticket: string, code: string, trust: boolean, byEmail = false): Promise<LoginStep | LoginProblem> {
  return next("code", { ticket, code, trust }, byEmail ? WRONG_EMAIL_CODE : /^[\d\s]+$/.test(code) ? "Ce code ne marche pas. Il change toutes les 30 secondes : prenez le suivant." : "Ce code ne marche pas, ou il a déjà servi.");
}

export async function activate(ticket: string, code: string, by: "app" | "email" = "app"): Promise<LoginStep | LoginProblem> {
  return next("setup", { ticket, code, by }, by === "email" ? WRONG_EMAIL_CODE : "Ce code ne marche pas. Attendez le suivant, et vérifiez l'heure de votre téléphone.");
}

export async function postpone(ticket: string): Promise<LoginStep | LoginProblem> {
  return next("later", { ticket });
}

/** The answer is the same whether the account exists or not: only a CRM that is down shows. */
export async function askNewPassword(email: string): Promise<{ sent: boolean }> {
  const res = await askCrm("access/forgot", { email: String(email).trim() }, 8000);
  if (!res?.ok) return { sent: false };
  const { invite } = (await res.json()) as { invite: Invite | null };
  // After the answer: the time it takes must not say either.
  if (invite) after(() => sendAccessEmail(invite).catch((e) => console.error("Access email failed", e instanceof Error ? e.message : e)));
  return { sent: true };
}
