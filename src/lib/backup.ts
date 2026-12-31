// The CRM's backups (crm/app/Services/Backup): what the page receives, and how a date is said.

export type Copy = {
  id: number;
  kind: "nuit" | "main" | "avant";
  state: "en_cours" | "complete" | "echouee";
  step: "donnees" | "documents" | "relecture";
  attempts: number;
  error: string | null;
  size: number;
  counts: { clients: number; trips: number; documents: number } | null;
  at: string;
  /** What its last trial said; null when it never had one. */
  trial: boolean | null;
  /** Complete, and made with the key in use today. */
  openable: boolean;
  /** Documents the CRM lists but whose file is gone. */
  lost: string[];
};

export type BackupHealth = "ok" | "late" | "failed" | "setup";
export type BackupStatus = { health: BackupHealth; last_at: string | null; keepers: string[] };

export type Backups = {
  health: BackupHealth;
  storage: boolean;
  key: boolean;
  key_checked_at: string | null;
  keep_days: number;
  last_id: number | null;
  trial: { at: string; ok: boolean } | null;
  returned: { to: string; before: number; at: string } | null;
  warned: string[];
  copies: Copy[];
};

export type ErasedClient = { id: number; copy: number; at: string; by: string | null; name: string; requests: number; quotes: number; trips: number; documents: number };

export type Losses = {
  lost: Record<"clients" | "requests" | "quotes" | "trips" | "payments" | "documents" | "exchanges", number>;
  erased: { id: number; name: string }[];
};

export type ReturnStep = { step: "before" | "documents" | "done"; left?: number };

const ZONE = "Europe/Paris";
const day = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: ZONE });
export const hour = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" });

/** "Cette nuit", "Hier", "Mardi 12 janvier". */
export function copyDay(iso: string, kind?: Copy["kind"]): string {
  const d = new Date(iso);
  if (day(d) === day(new Date())) return kind === "nuit" ? "Cette nuit" : "Aujourd'hui";
  if (day(d) === day(new Date(Date.now() - 86_400_000))) return "Hier";
  const text = d.toLocaleDateString("fr-FR", { timeZone: ZONE, weekday: "long", day: "numeric", month: "long" });
  return text[0].toUpperCase() + text.slice(1);
}

export const copyName = (c: Pick<Copy, "at" | "kind">) => `${copyDay(c.at, c.kind)}, ${hour(c.at)}`;
/** Inside a sentence. */
export const lower = (text: string) => text[0].toLowerCase() + text.slice(1);

export const fileSize = (bytes: number) =>
  bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} Ko` : `${(bytes / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;

const n = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;
export const contents = (c: NonNullable<Copy["counts"]>) => `${n(c.clients, "client")}, ${n(c.trips, "dossier")}, ${n(c.documents, "document")}`;
/** What an erased client had. "devis" never changes. */
export const belongings = (c: ErasedClient) =>
  [c.trips && n(c.trips, "dossier"), c.quotes && `${c.quotes} devis`, c.documents && n(c.documents, "document"), !c.trips && !c.quotes && c.requests && n(c.requests, "demande")].filter(Boolean).join(", ") || "sa fiche seule";
