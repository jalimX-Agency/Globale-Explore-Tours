// Server-only: sends a quote to the client with its PDF.
import { Resend } from "resend";
import { emailParagraph, escapeHtml, renderEmailShell } from "./email-templates";

const DOMAIN = "globaleexploretours.com";
const AGENCY = "Globale Explore Tours";
// The mailboxes that exist: anyone else writes as the agency, so an answer always reaches someone.
const SENDERS: Record<string, string> = {
  [`laura.sdy@${DOMAIN}`]: "Laura",
  [`marjorie.herr@${DOMAIN}`]: "Marjorie Herr",
  [`anais.portier@${DOMAIN}`]: "Anaïs Portier",
};

export function quoteSender(email: string | null | undefined): { from: string; signature: string } {
  const name = SENDERS[email?.toLowerCase() ?? ""];
  return name
    ? { from: `${name} - ${AGENCY} <${email!.toLowerCase()}>`, signature: `${name}\n${AGENCY}` }
    : { from: `${AGENCY} <contact@${DOMAIN}>`, signature: `L'équipe ${AGENCY}` };
}

/** Returns what went wrong, or null once the email is accepted. `key` stops the same email leaving twice. */
export async function sendQuoteEmail(mail: {
  from: string; to: string; subject: string; message: string; filename: string; pdf: ArrayBuffer; key: string;
}): Promise<string | null> {
  if (!process.env.RESEND_API_KEY) return "L'envoi d'emails n'est pas configuré. Téléchargez le PDF, puis choisissez « Déjà envoyé autrement ».";
  const paragraphs = mail.message.split(/\n{2,}/).map((p) => emailParagraph(escapeHtml(p.trim()).replace(/\n/g, "<br />")));
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send(
    {
      from: mail.from,
      to: mail.to,
      subject: mail.subject,
      text: mail.message,
      html: renderEmailShell({ previewText: escapeHtml(mail.subject), bodyHtml: paragraphs.join("") }),
      attachments: [{ filename: mail.filename, content: Buffer.from(mail.pdf).toString("base64") }],
    },
    { idempotencyKey: mail.key },
  );
  // Same key, other bytes (a PDF carries its creation time): this very email already left.
  if (!error || error.name === "invalid_idempotent_request") return null;
  console.error("Quote email refused", error.name, error.message);
  return "L'email n'est pas parti. Le devis reste en brouillon : vérifiez l'adresse et réessayez.";
}
