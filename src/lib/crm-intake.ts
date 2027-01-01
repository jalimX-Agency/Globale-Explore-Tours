// Server-only. What visitors send goes to the CRM, the only place it is kept. When the CRM cannot
// be reached, the submission waits in the website database under an id starting with "q_", is sent
// later, and is then removed from here.
//
// Rows without that prefix date from before the CRM took over. They are imported on demand and left
// in place until the old tables are dropped.
import { db } from "@/lib/db";
import type { BackupAlert } from "@/lib/backup-alert";
import { passAlerts } from "@/lib/crm-alerts";
import type { Morning } from "@/lib/morning-email";

export const QUEUE_PREFIX = "q_";

export type IntakeKind = "requests" | "messages";
type Payload = Record<string, unknown> & { uid: string };

/** The CRM's answer, whatever its status; null when it gave none. */
export async function askCrm(path: string, body: unknown, timeout = 5000): Promise<Response | null> {
  const base = process.env.CRM_API_URL;
  const key = process.env.CRM_INTAKE_KEY;
  if (!base || !key) return null;
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/api/intake/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "x-intake-key": key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
      cache: "no-store",
    });
    if (!path.startsWith("alerts")) passAlerts(res);
    return res;
  } catch (error) {
    console.error(`CRM intake ${path} unreachable`, error);
    return null;
  }
}

async function intake<T>(path: string, body: unknown, timeout?: number): Promise<T | null> {
  const res = await askCrm(path, body, timeout);
  if (!res) return null;
  if (!res.ok) {
    console.error(`CRM intake ${path}: HTTP ${res.status}`);
    return null;
  }
  try {
    return (await res.json()) as T;
  } catch (error) {
    console.error(`CRM intake ${path}: unreadable answer`, error);
    return null;
  }
}

/** For a new request: what to answer the visitor, and who asked to be told at once. */
export type IntakeAnswer = { created: boolean; acknowledgment?: { subject: string; message: string } | null; notify?: string[] };

/** The CRM's answer once it holds the submission (including when it already had it); null when it does not. */
export function sendToCrm(kind: IntakeKind, payload: Payload): Promise<IntakeAnswer | null> {
  return intake<IntakeAnswer>(kind, payload);
}

/** The acknowledgment left: it joins the client's history. */
export function acknowledged(uid: string, text: { subject: string; message: string }) {
  return intake("acknowledged", { uid, ...text });
}

/** What each person has to do today; `backup` when the last night left no copy. */
export function morningList(): Promise<{ date: string; people: Morning[]; backup: BackupAlert | null } | null> {
  return intake("morning", {}, 30_000);
}

/** One more step of the night's backup; without an id, its start. "setup": not configured yet. */
export function backupStep(id?: number): Promise<{ state: "setup" | "en_cours" | "complete" | "echouee"; id?: number; alert?: BackupAlert | null } | null> {
  return intake("backup", id ? { id } : { new: true }, 90_000);
}

type BookingLike = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  preferredDate?: Date | null;
  guests: number;
  children: number;
  duration: string;
  budget: string;
  destinationsInterest: string;
  hearAboutUs: string;
  message: string;
  language: string;
};

export function requestPayload(id: string, b: BookingLike, tourName: string | null | undefined, extra: { receivedAt?: Date; status?: string; tourLabel?: string } = {}): Payload {
  return {
    uid: `site:${id}`,
    first_name: b.firstName,
    last_name: b.lastName,
    email: b.email,
    phone: b.phone || null,
    language: b.language,
    tour_name: tourName ?? null,
    tour_label: extra.tourLabel,
    destinations: b.destinationsInterest || null,
    preferred_date: b.preferredDate ? b.preferredDate.toISOString().slice(0, 10) : null,
    adults: b.guests,
    children: b.children,
    duration: b.duration || null,
    budget: b.budget || null,
    heard_about: b.hearAboutUs || null,
    message: b.message || null,
    received_at: extra.receivedAt?.toISOString(),
    status: extra.status,
  };
}

type MessageLike = { name: string; email: string; phone: string; subject: string; message: string };

export function messagePayload(id: string, m: MessageLike, extra: { language?: string; receivedAt?: Date; read?: boolean } = {}): Payload {
  return {
    uid: `site:${id}`,
    name: m.name,
    email: m.email,
    phone: m.phone || null,
    subject: m.subject || null,
    message: m.message,
    language: extra.language,
    received_at: extra.receivedAt?.toISOString(),
    read: extra.read,
  };
}

/** Ids still waiting: the queue, plus history the CRM has never received (only the queue if it is unreachable). */
async function waiting() {
  const [bookings, messages] = await Promise.all([
    db.booking.findMany({ select: { id: true } }),
    db.contactMessage.findMany({ select: { id: true } }),
  ]);
  const uids = [...bookings, ...messages].map((r) => `site:${r.id}`);
  const answer = uids.length ? await intake<{ missing: string[] }>("missing", { uids }) : { missing: [] };
  const missing = new Set(answer?.missing);
  const pending = (r: { id: string }) => r.id.startsWith(QUEUE_PREFIX) || missing.has(`site:${r.id}`);
  return { bookings: bookings.filter(pending).map((r) => r.id), messages: messages.filter(pending).map((r) => r.id) };
}

/** null when the site's database does not answer: the CRM lists must still open without it. */
export async function countWaiting(): Promise<{ bookings: number; messages: number } | null> {
  try {
    const ids = await waiting();
    return { bookings: ids.bookings.length, messages: ids.messages.length };
  } catch (e) {
    console.error("Site database unavailable", e);
    return null;
  }
}

/** Sends what is waiting. `history` also imports what predates the CRM. */
export async function flushToCrm({ history = false }: { history?: boolean } = {}) {
  const queued = { startsWith: QUEUE_PREFIX };
  const ids = history ? await waiting() : null;
  const [bookings, messages] = await Promise.all([
    db.booking.findMany({
      where: { id: ids ? { in: ids.bookings } : queued },
      orderBy: { createdAt: "asc" },
      include: { tour: { select: { name: true } } },
    }),
    db.contactMessage.findMany({ where: { id: ids ? { in: ids.messages } : queued }, orderBy: { createdAt: "asc" } }),
  ]);

  const jobs = [
    ...bookings.map((b) => ({
      id: b.id,
      send: () => sendToCrm("requests", requestPayload(b.id, b, b.tour?.name, { receivedAt: b.createdAt, status: b.status })),
      remove: () => db.booking.deleteMany({ where: { id: b.id } }),
    })),
    ...messages.map((m) => ({
      id: m.id,
      send: () => sendToCrm("messages", messagePayload(m.id, m, { receivedAt: m.createdAt, read: m.read })),
      remove: () => db.contactMessage.deleteMany({ where: { id: m.id } }),
    })),
  ];

  let sent = 0;
  let inARow = 0;
  for (const job of jobs) {
    if (await job.send()) {
      sent++;
      inARow = 0;
      if (job.id.startsWith(QUEUE_PREFIX)) await job.remove();
    } else if (++inARow === 3) {
      break; // the CRM is down: the rest waits
    }
  }
  return { sent, failed: jobs.length - sent };
}
