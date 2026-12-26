// Server-only: tells the direction that the account clients pay into has changed.
import { Resend } from "resend";
import { SHARED_MAILBOX, teamMailbox } from "./client-email";
import { emailButton, emailParagraph, escapeHtml, renderEmailShell } from "./email-templates";

const FROM = "Globale Explore Tours <noreply@globaleexploretours.com>";
const PAGE = "https://www.globaleexploretours.com/admin/reglages/banque";

/** Only the last four characters of each account ever leave by email. */
export type BankAlert = { to: string[]; by: string; old: string | null; new: string };

export async function sendBankAccountAlert(alert: BankAlert, key: string): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) return false;
  const to = [...new Set(alert.to.map(teamMailbox).filter((a): a is string => a !== null))];
  const by = escapeHtml(alert.by);
  const what = !alert.old
    ? `${by} a ajouté le compte bancaire qui se termine par <strong>${escapeHtml(alert.new)}</strong>.`
    : alert.old === alert.new
      ? `${by} a corrigé les informations du compte bancaire qui se termine par <strong>${escapeHtml(alert.new)}</strong>.`
      : `${by} a remplacé le compte bancaire qui se termine par ${escapeHtml(alert.old)} par celui qui se termine par <strong>${escapeHtml(alert.new)}</strong>.`;
  const bodyHtml = [
    emailParagraph(what),
    emailParagraph("Vos clients paieront sur ce compte."),
    emailParagraph(`<strong>Vous n'êtes pas au courant ?</strong> Appelez ${by}, remettez le bon compte, puis changez les mots de passe.`),
    emailButton("Vérifier le compte", PAGE),
  ].join("");
  try {
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send(
      { from: FROM, to: to.length ? to : [SHARED_MAILBOX], subject: "Le compte bancaire de l'agence a été modifié", html: renderEmailShell({ previewText: `Modifié par ${by}`, bodyHtml }) },
      { idempotencyKey: `banque-${key}` },
    );
    if (error) console.error("Bank alert refused", error.name, error.message);
    return !error;
  } catch (e) {
    console.error("Bank alert failed", e);
    return false;
  }
}
