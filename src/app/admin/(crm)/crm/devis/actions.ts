"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { crmFetch, crmFile, CrmApiError } from "@/lib/crm";
import type { QuoteDetail, QuoteLine } from "@/lib/crm-types";
import { quoteSender, sendQuoteEmail } from "@/lib/quote-email";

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
  const { from } = quoteSender(session?.user?.email);
  let quote: QuoteDetail;
  let pdf: ArrayBuffer;
  try {
    [quote, pdf] = await Promise.all([crmFetch<QuoteDetail>(`/quotes/${id}`), crmFile(`/quotes/${id}/pdf`, { envoi: 1 })]);
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: e.message };
  }

  const key = `devis-${id}-${createHash("sha256").update(JSON.stringify([quote, mail])).digest("hex")}`;
  const problem = await sendQuoteEmail({ ...mail, from, filename: quote.filename, pdf, key });
  if (problem) return { error: problem };

  try {
    const res = await change(`/quotes/${id}/sent`, "POST", mail);
    if (res.quote) return res;
  } catch (e) {
    console.error("Quote emailed but not recorded", id, e);
  }
  return { error: "L'email est parti, mais le CRM ne l'a pas enregistré. Ne le renvoyez pas : choisissez « Déjà envoyé autrement »." };
}
