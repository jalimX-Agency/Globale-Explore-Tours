// Server-only: what each person of the team has to do today, sent once in the morning (api/cron/matin).
import { Resend } from "resend";
import { noticeHref, type NoticeTarget } from "./crm-types";
import { teamMailbox } from "./client-email";
import { emailButton, emailEyebrow, emailParagraph, escapeHtml, renderEmailShell } from "./email-templates";

const FROM = "Globale Explore Tours <noreply@globaleexploretours.com>";
const BASE_URL = "https://www.globaleexploretours.com";
const SHOWN = 15;

type Item = { title: string; detail: string; late: boolean; target: NoticeTarget | null };
export type Morning = { id: number; name: string; email: string; items: Item[] };

const line = ({ title, detail, late, target }: Item) => {
  const text = `<strong${late ? ' style="color:#b3261e;"' : ""}>${escapeHtml(title)}</strong>`;
  return emailParagraph(`${target ? `<a href="${BASE_URL}${noticeHref(target)}" style="color:#1a1a1a;">${text}</a>` : text}<br /><span style="color:#6b6b6b;">${escapeHtml(detail)}</span>`);
};

export function morningEmail({ name, items }: Morning): { subject: string; html: string } {
  const n = items.length;
  const shown = items.slice(0, SHOWN);
  const late = shown.filter((i) => i.late);
  const today = shown.filter((i) => !i.late);
  const subject = `Votre journée : ${n} chose${n > 1 ? "s" : ""} à faire`;
  const bodyHtml = [
    emailParagraph(`Bonjour ${escapeHtml(name.split(" ")[0])},`),
    late.length > 0 && emailEyebrow("En retard") + late.map(line).join(""),
    today.length > 0 && emailEyebrow("Aujourd'hui") + today.map(line).join(""),
    n > SHOWN && emailParagraph(`Et ${n - SHOWN} autre${n - SHOWN > 1 ? "s" : ""} dans le CRM.`),
    emailButton("Ouvrir le CRM", `${BASE_URL}/admin/crm`),
    emailParagraph(`<span style="font-size:13px; color:#6b6b6b;">Un seul email par jour, seulement s'il y a quelque chose à faire. <a href="${BASE_URL}/admin/profil#emails" style="color:#6b6b6b;">Ne plus le recevoir</a></span>`),
  ].filter(Boolean).join("");
  return { subject, html: renderEmailShell({ previewText: escapeHtml(items.map((i) => i.title).slice(0, 3).join(" · ")), bodyHtml }) };
}

/** Sends each person theirs. The day is part of the key: running twice the same morning sends nothing twice. */
export async function sendMorningEmails(date: string, people: Morning[]): Promise<{ sent: number; failed: number }> {
  const resend = new Resend(process.env.RESEND_API_KEY);
  let sent = 0;
  let failed = 0;
  // One at a time: the email service limits how many it takes per second.
  for (const person of people) {
    const to = teamMailbox(person.email);
    if (!to) continue;
    const { error } = await resend.emails.send({ from: FROM, to, ...morningEmail(person) }, { idempotencyKey: `matin-${person.id}-${date}` });
    if (error && error.name !== "invalid_idempotent_request") {
      failed++;
      console.error("Morning email refused", error.name, error.message);
    } else sent++;
  }
  return { sent, failed };
}
