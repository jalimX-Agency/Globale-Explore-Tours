"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { clientSender, sendClientEmail, SHARED_MAILBOX, teamMailbox } from "@/lib/client-email";
import { crmFetch, crmFile, CrmApiError } from "@/lib/crm";
import type { ComposeContext, EmailChoices, EmailTemplate, EmailTemplateList, Lang, NoticeList, TemplateText, TripDetail } from "@/lib/crm-types";
import { fileName, MAX_EMAIL_BYTES } from "@/lib/documents";
import { fillSample } from "@/lib/message-sample";

/** What the message is about; neither: the CRM looks for the quote or the trip under way. */
export type About = { quote_id?: number; trip_file_id?: number; request_id?: number };

export type Compose = ComposeContext & { signatures: Record<Lang, string>; mailbox: string };

const sentence = (e: CrmApiError) => Object.values((e.body?.errors ?? {}) as Record<string, string[]>)[0]?.[0] ?? e.message;

export async function openCompose(contactId: number, about: About): Promise<{ compose: Compose; error?: never } | { compose?: never; error: string }> {
  try {
    const [context, session] = await Promise.all([crmFetch<ComposeContext>(`/contacts/${contactId}/compose`, { query: about }), getServerSession(authOptions)]);
    const { signatures, mailbox } = clientSender(session?.user?.email);
    return { compose: { ...context, signatures, mailbox } };
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: sentence(e) };
  }
}

export type Outgoing = {
  /** The same one for every attempt at this message: it can then neither leave nor be recorded twice. */
  uid: string;
  channel: "email" | "whatsapp";
  template: string;
  language: Lang;
  subject: string;
  message: string;
  remind_on: string | null;
  /** The documents of the trip that go with it. */
  document_ids?: number[];
};

export type SendResult = { ok: true; trip?: TripDetail; error?: never } | { ok?: never; trip?: never; error: string };

/** Sends the email (a WhatsApp message has already left by hand), then records it with its reminder. */
export async function sendMessage(contactId: number, about: About, out: Outgoing): Promise<SendResult> {
  const session = await getServerSession(authOptions);
  const { from, signatures } = clientSender(session?.user?.email);
  const message = `${out.message.trim()}\n\n${signatures[out.language]}`;
  const subject = out.subject.trim();
  try {
    if (out.channel === "email") {
      // The address comes from the CRM, which also checks that this person may write to this client.
      const { contact, documents = [] } = await crmFetch<ComposeContext>(`/contacts/${contactId}/compose`, { query: about });
      if (!contact.email) return { error: "Ce client n'a pas d'adresse email." };
      // Taken from the CRM's own list: a passport or an internal paper is never on it.
      const wanted = out.document_ids ?? [];
      const joined = documents.filter((d) => wanted.includes(d.id));
      if (joined.length < wanted.length) return { error: "Un document joint n'existe plus. Fermez ce message et rouvrez-le." };
      if (joined.reduce((sum, d) => sum + d.size, 0) > MAX_EMAIL_BYTES) return { error: "Les pièces jointes sont trop lourdes pour un email. Retirez-en une." };
      const files = await Promise.all(joined.map(async (d) => ({ filename: fileName(d), content: await crmFile(`/trip-files/${about.trip_file_id}/documents/${d.id}/file`) })));
      const key = `message-${out.uid}-${createHash("sha256").update(JSON.stringify([contact.email, subject, message, ...wanted])).digest("hex").slice(0, 32)}`;
      if (await sendClientEmail({ from, to: contact.email, subject, message, language: out.language, key, files })) {
        return { error: "L'email n'est pas parti : le service d'envoi ne répond pas. Votre texte est gardé. Réessayez, ou passez par WhatsApp." };
      }
    }
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: sentence(e) };
  }

  let trip: TripDetail | undefined;
  try {
    await crmFetch(`/contacts/${contactId}/messages`, { method: "POST", body: { ...about, ...out, subject, message } });
    if (about.trip_file_id) trip = await crmFetch<TripDetail>(`/trip-files/${about.trip_file_id}`);
  } catch (e) {
    if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e;
    console.error("Message sent but not recorded", contactId, e);
    return {
      error: out.channel === "email"
        ? "L'email est parti, mais le CRM ne l'a pas noté. Cliquez encore sur Envoyer : il ne partira pas deux fois."
        : "Le CRM ne l'a pas noté. Réessayez.",
    };
  }
  revalidatePath("/admin/crm", "layout");
  revalidatePath("/admin/reglages/banque"); // its list of clients to tell
  return { ok: true, trip };
}

/** Null when the CRM does not answer: the bell keeps what it already shows. */
async function notices(work: Promise<NoticeList>): Promise<NoticeList | null> {
  return work.catch((e) => {
    if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e;
    return null;
  });
}

export async function fetchNotices() {
  return notices(crmFetch<NoticeList>("/notifications"));
}

/** Without `keys`, all of them. */
export async function readNotices(keys?: string[]) {
  return notices(crmFetch<NoticeList>("/notifications/read", { method: "POST", body: { keys } }));
}

export type TemplatesResult = { list: EmailTemplateList; error?: never } | { list?: never; error: string };

export async function saveTemplate(key: string, texts: EmailTemplate["texts"], reviewLink: string | null): Promise<TemplatesResult> {
  try {
    const list = await crmFetch<EmailTemplateList>(`/email-templates/${encodeURIComponent(key)}`, { method: "PUT", body: { texts, review_link: reviewLink } });
    revalidatePath("/admin/crm/modeles", "layout");
    return { list };
  } catch (e) {
    if (!(e instanceof CrmApiError)) throw e;
    return { error: sentence(e) };
  }
}

/** The text on screen, filled with a made-up client, sent to the person writing it and to no one else. */
export async function sendTestEmail(text: TemplateText, language: Lang, reviewLink: string | null): Promise<{ to: string; error?: never } | { to?: never; error: string }> {
  await crmFetch("/email-templates"); // administrators only
  const session = await getServerSession(authOptions);
  const { from, signatures } = clientSender(session?.user?.email);
  const to = teamMailbox(session?.user?.email) ?? SHARED_MAILBOX;
  const fill = (s: string) => fillSample(s, language, reviewLink);
  const problem = await sendClientEmail({ from, to, language, key: `test-${randomUUID()}`, subject: `[Test] ${fill(text.subject)}`, message: `${fill(text.body)}\n\n${signatures[language]}` });
  return problem ? { error: "Le test n'est pas parti : le service d'envoi ne répond pas. Réessayez." } : { to };
}

export async function saveEmailChoices(choices: EmailChoices): Promise<{ ok: boolean }> {
  try {
    await crmFetch("/notifications/choices", { method: "PUT", body: choices });
    return { ok: true };
  } catch (e) {
    if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e;
    return { ok: false };
  }
}
