// Accounts, login steps and devices: shared by the server actions and the screens that show them.

export type CrmRole = "direction" | "tech_admin" | "apporteur";

export const ROLES: Record<CrmRole, { label: string; hint: string }> = {
  direction: { label: "Direction", hint: "Tout le CRM et le site, y compris les chiffres." },
  tech_admin: { label: "Administrateur technique", hint: "Les mêmes droits, et les sauvegardes : pour la personne qui s'occupe de l'outil." },
  apporteur: { label: "Apporteur d'affaires", hint: "Seulement ses clients et sa commission. Jamais les chiffres de l'agence, et aucune suppression." },
};

export const PASSWORD_MIN = 12;
export const EMAIL = /^\S+@\S+\.\S+$/;

/** What a codes application needs. `qr` is the path of the drawing, `size` its side in squares. */
export type TwoFactorSetup = { secret: string; uri: string; qr: { d: string; size: number } };

export type LoginStep =
  | { step: "done"; ticket: string; codes?: string[] }
  | { step: "code"; ticket: string; /** The code comes by email, to this half-hidden address. */ by?: "email"; to?: string; /** Why that email did not leave. */ problem?: string }
  | ({ step: "setup"; ticket: string; /** Until when it can wait; null when it cannot any more. */ later: string | null; /** Where a code by email would go; missing while an older CRM is deployed. */ to?: string } & TwoFactorSetup);

/** `restart`: this login is over, back to the password. `locked`: minutes to wait. */
export type LoginProblem = { step: "error"; message: string; restart?: boolean; locked?: number };

/** Nothing when the email left. `restart`: this login is over. */
export type CodeSent = { error?: string; restart?: boolean };

/** Seconds before another code can be asked for; the CRM holds to the same. */
export const CODE_PAUSE = 45;

export type Security = {
  two_factor: { on: boolean; /** Missing while an older CRM is deployed. */ by?: "app" | "email"; since?: string | null; email?: string; required: boolean; due_at: string | null; codes_left: number };
  devices: { id: number; name: string; seen_at: string; here: boolean }[];
};

export type Person = {
  id: number;
  name: string;
  email: string;
  active: boolean;
  role: CrmRole;
  me: boolean;
  apporteur_id: number | null;
  access: "used" | "invited" | "expired" | "never";
  last_login_at: string | null;
  two_factor: boolean;
  by_email?: boolean;
  due_at: string | null;
  work: { trips: number; requests: number; tasks: number } | null;
};

const ZONE = "Europe/Paris";
const day = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: ZONE });

export const shortDay = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { timeZone: ZONE, day: "2-digit", month: "2-digit" });

/** "Aujourd'hui à 08:41". */
export function when(iso: string): string {
  const d = new Date(iso);
  const now = Date.now();
  const name = day(d) === day(new Date(now)) ? "Aujourd'hui" : day(d) === day(new Date(now - 86_400_000)) ? "Hier" : day(d);
  return `${name} à ${d.toLocaleTimeString("fr-FR", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" })}`;
}

/** The day has not come yet. */
export const ahead = (iso: string | null): iso is string => !!iso && Date.parse(iso) > Date.now();

/** Whole days left, at least one while there is still time. */
export const daysLeft = (iso: string) => Math.max(1, Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000));

export const isAdminRole = (role: CrmRole) => role !== "apporteur";

/** An administrator who comes in with a password only. */
export const unprotected = (p: Person) => p.active && isAdminRole(p.role) && !p.two_factor && p.access === "used";

/** "Chrome sur Windows": enough to recognise one's own devices. */
export function deviceName(agent: string | null | undefined): string {
  const ua = agent ?? "";
  const pick = (list: [RegExp, string][]) => list.find(([r]) => r.test(ua))?.[1];
  const app = pick([[/Edg/, "Edge"], [/OPR|Opera/, "Opera"], [/SamsungBrowser/, "Samsung Internet"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]]);
  const on = pick([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X/, "Mac"], [/Linux/, "Linux"]]);
  return app && on ? `${app} sur ${on}` : (app ?? on ?? "Appareil inconnu");
}
