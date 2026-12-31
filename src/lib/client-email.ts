// Server-only: emails a person of the agency sends to a client.
import { Resend } from "resend";
import type { Lang } from "./crm-types";
import { emailParagraph, escapeHtml, renderEmailShell } from "./email-templates";

const DOMAIN = "globaleexploretours.com";
const AGENCY = "Globale Explore Tours";
export const SHARED_MAILBOX = `contact@${DOMAIN}`;
// The mailboxes that exist: anyone else writes as the agency, so an answer always reaches someone.
const SENDERS: Record<string, string> = {
  [`laura.sdy@${DOMAIN}`]: "Laura",
  [`marjorie.herr@${DOMAIN}`]: "Marjorie Herr",
  [`anais.portier@${DOMAIN}`]: "Anaïs Portier",
};

const REGARDS: Record<Lang, string> = { fr: "Bien cordialement,", en: "Kind regards,", es: "Un cordial saludo," };
const TEAM: Record<Lang, string> = { fr: `L'équipe ${AGENCY}`, en: `The ${AGENCY} team`, es: `El equipo de ${AGENCY}` };

export type Sender = { from: string; mailbox: string; signatures: Record<Lang, string> };

/** Who an email leaves as, where its answer lands, and how it is signed. Without an account: the whole team. */
export function clientSender(email?: string | null): Sender {
  const address = email?.toLowerCase() ?? "";
  const name = SENDERS[address];
  const sign = (l: Lang) => `${REGARDS[l]}\n${name ? `${name}\n${AGENCY}` : TEAM[l]}`;
  return {
    from: name ? `${name} - ${AGENCY} <${address}>` : `${AGENCY} <${SHARED_MAILBOX}>`,
    mailbox: name ? address : SHARED_MAILBOX,
    signatures: { fr: sign("fr"), en: sign("en"), es: sign("es") },
  };
}

/** Where the CRM can write to a member of the team; null for an account whose address receives nothing. */
export function teamMailbox(email?: string | null): string | null {
  const address = email?.toLowerCase() ?? "";
  if (!address) return null;
  return address.endsWith(`@${DOMAIN}`) && !SENDERS[address] && address !== SHARED_MAILBOX ? null : address;
}

/** Where a link to an account goes: the address typed for it, even a new one. Only the first shared account has no mailbox. */
export const accessMailbox = (email: string): string | null => (email.toLowerCase() === `admin@${DOMAIN}` ? null : email);

/** The written message as an email: paragraphs, line breaks and links. */
export function messageHtml(message: string): string {
  return message
    .split(/\n{2,}/)
    .map((p) => {
      const text = escapeHtml(p.trim()).replace(/\n/g, "<br />");
      return emailParagraph(text.replace(/https:\/\/[^\s<]+[^\s<.,;:!?)]/g, (url) => `<a href="${url}" style="color:#1a1a1a;">${url}</a>`));
    })
    .join("");
}

/** Null once the email is accepted. `key` stops the same email leaving twice. */
export async function sendClientEmail(mail: {
  from: string; to: string; subject: string; message: string; language: Lang; key: string; files?: { filename: string; content: ArrayBuffer }[];
}): Promise<"unconfigured" | "refused" | null> {
  if (!process.env.RESEND_API_KEY) return "unconfigured";
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send(
    {
      from: mail.from,
      to: mail.to,
      subject: mail.subject,
      text: mail.message,
      html: renderEmailShell({ previewText: escapeHtml(mail.subject), bodyHtml: messageHtml(mail.message), language: mail.language }),
      ...(mail.files?.length ? { attachments: mail.files.map((f) => ({ filename: f.filename, content: Buffer.from(f.content).toString("base64") })) } : {}),
    },
    { idempotencyKey: mail.key },
  );
  // Same key, other bytes (a PDF carries its creation time): this very email already left.
  if (!error || error.name === "invalid_idempotent_request") return null;
  console.error("Client email refused", error.name, error.message);
  return "refused";
}
