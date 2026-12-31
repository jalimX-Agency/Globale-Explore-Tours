"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { crmFetch, crmFile, CrmApiError } from "@/lib/crm";
import { inDays } from "@/lib/crm-types";
import type { QuoteClient, QuoteDetail, QuoteLine } from "@/lib/crm-types";
import { clientSender, sendClientEmail } from "@/lib/client-email";

export type QuoteResult = { quote: QuoteDetail; error?: never } | { quote?: never; error: string };

export type QuoteValues = {
  subject: string;
  departure_on: string | null;
  return_on: string | null;
  travelers_count: number;
  program: string;
  validity_days: number;
  lines: QuoteLine[];
};

/** Every change goes through here: a refusal comes back as a sentence, success refreshes the CRM pages. */
async function change(path: string, method: string, body?: unknown): Promise<QuoteResult> {
  let quote: QuoteDetail;
  try {
    quote = await crmFetch<QuoteDetail>(path, { method, body });
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    const errors = (e.body?.errors ?? {}) as Record<string, string[]>;
    return { error: Object.values(errors)[0]?.[0] ?? e.message };
  }
  revalidatePath("/admin/crm", "layout");
  return { quote };
}

/** Opens the request's quote, preparing it the first time. */
export async function openQuote(requestId: number): Promise<{ error: string }> {
  const res = await change(`/requests/${requestId}/quote`, "POST");
  if (!res.quote) return { error: res.error };
  redirect(`/admin/crm/devis/${res.quote.id}`);
}

export async function findQuoteClients(q: string): Promise<{ data: QuoteClient[]; more: boolean }> {
  return crmFetch("/quotes/clients", { query: { q: q || undefined } });
}

export type NewQuoteInput =
  | { contact_id: number; destination: string }
  | { first_name: string; last_name: string; email: string; phone: string; country: string; destination: string };

/** A quote for a client who has no trip yet, or no record yet: whatever is missing is created with it, or nothing is. `source`: how they asked. */
export async function startQuote({ voyage, ...input }: NewQuoteInput & { source: string; /** A trip of the website to put in it. */ voyage?: string }): Promise<{ error: string; duplicate?: { id: number; name: string; archived: boolean } }> {
  let quote: QuoteDetail;
  try {
    quote = await crmFetch<QuoteDetail>("/quotes", { method: "POST", body: input });
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    const errors = (e.body?.errors ?? {}) as Record<string, string[]>;
    const id = e.body?.duplicate_id;
    return {
      error: Object.values(errors)[0]?.[0] ?? e.message,
      duplicate: typeof id === "number" ? { id, name: String(e.body?.duplicate_name ?? "ce contact"), archived: e.body?.duplicate_archived === true } : undefined,
    };
  }
  revalidatePath("/admin/crm", "layout");
  redirect(`/admin/crm/devis/${quote.id}${voyage ? `?${new URLSearchParams({ voyage })}` : ""}`);
}

/** Only a draft can go, with the trip that was added for it alone; the client's record stays. */
export async function deleteQuote(id: number): Promise<{ error?: string }> {
  try {
    await crmFetch(`/quotes/${id}`, { method: "DELETE" });
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    if (e.status !== 404) return { error: e.message };
  }
  return {};
}

/** One action on the ticked quotes. `kept`: the references that could not follow, for the message. */
export async function bulkQuotes(ids: number[], action: "follow_up" | "delete", days = 1): Promise<{ done: number; kept: string[]; error?: never } | { error: string }> {
  try {
    const res = await crmFetch<{ done: number; kept: string[] }>("/quotes/bulk", {
      method: "POST",
      body: { ids, action, ...(action === "follow_up" ? { next_follow_up_at: inDays(days) } : {}) },
    });
    revalidatePath("/admin/crm", "layout");
    return res;
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.message };
  }
}

export async function saveQuote(id: number, values: QuoteValues): Promise<QuoteResult> {
  return change(`/quotes/${id}`, "PUT", values);
}

export async function newQuoteVersion(id: number): Promise<{ error: string }> {
  const res = await change(`/quotes/${id}/version`, "POST");
  if (!res.quote) return { error: res.error };
  redirect(`/admin/crm/devis/${res.quote.id}`);
}

export async function acceptQuote(id: number): Promise<QuoteResult> {
  return change(`/quotes/${id}/accept`, "POST");
}

export async function refuseQuote(id: number, reason: string): Promise<QuoteResult> {
  return change(`/quotes/${id}/refuse`, "POST", { reason });
}

/** The client got it by hand, WhatsApp or another mailbox. */
export async function markQuoteSent(id: number): Promise<QuoteResult> {
  return change(`/quotes/${id}/sent`, "POST", {});
}

export async function sendQuote(id: number, mail: { to: string; subject: string; message: string }): Promise<QuoteResult> {
  const session = await getServerSession(authOptions);
  const { from } = clientSender(session?.user?.email);
  let quote: QuoteDetail;
  let pdf: ArrayBuffer;
  try {
    [quote, pdf] = await Promise.all([crmFetch<QuoteDetail>(`/quotes/${id}`), crmFile(`/quotes/${id}/pdf`, { envoi: 1 })]);
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.message };
  }

  const key = `devis-${id}-${createHash("sha256").update(JSON.stringify([quote, mail])).digest("hex")}`;
  const problem = await sendClientEmail({ ...mail, from, language: quote.contact.language ?? "fr", files: [{ filename: quote.filename, content: pdf }], key });
  if (problem === "unconfigured") return { error: "L'envoi d'emails n'est pas configuré. Téléchargez le PDF, puis choisissez « Déjà envoyé autrement »." };
  if (problem) return { error: "L'email n'est pas parti. Le devis reste en brouillon : vérifiez l'adresse et réessayez." };

  try {
    const res = await change(`/quotes/${id}/sent`, "POST", mail);
    if (res.quote) return res;
  } catch (e) {
    console.error("Quote emailed but not recorded", id, e);
  }
  return { error: "L'email est parti, mais le CRM ne l'a pas enregistré. Ne le renvoyez pas : choisissez « Déjà envoyé autrement »." };
}
