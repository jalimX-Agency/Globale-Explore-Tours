// Server-only: a night without a backup is told to the administrators at once.
import { Resend } from "resend";
import { copyDay, hour, lower } from "./backup";
import { SHARED_MAILBOX, teamMailbox } from "./client-email";
import { emailButton, emailParagraph, escapeHtml, renderEmailShell } from "./email-templates";

const FROM = "Globale Explore Tours <noreply@globaleexploretours.com>";

/** `last`: the newest complete copy. `copied`: this night's copy is there, but something in it needs a look. Without `to`, the CRM could not even say who to warn: the shared mailbox gets it. */
export type BackupAlert = { to?: string[]; why: string; last?: string | null; copied?: boolean };

export async function sendBackupAlert(alert: BackupAlert, key: string): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) return false;
  const to = [...new Set((alert.to ?? []).map(teamMailbox).filter((a): a is string => a !== null))];
  const bodyHtml = [
    emailParagraph(`<strong>${escapeHtml(alert.why)}</strong>`),
    alert.last !== undefined && !alert.copied && emailParagraph(alert.last ? `Dernière copie complète : ${escapeHtml(lower(copyDay(alert.last)))} à ${hour(alert.last)}. Le travail fait depuis n'est pas protégé.` : "Il n'existe encore aucune copie complète."),
    emailParagraph(alert.last === undefined ? "Ouvrez le CRM. S'il ne s'ouvre pas, l'administrateur technique suit la fiche de secours." : alert.copied ? "Le détail est dans Réglages, puis Sauvegardes, en ouvrant la dernière copie." : "L'administrateur technique peut relancer une copie depuis Réglages, puis Sauvegardes."),
    emailButton(alert.last === undefined ? "Ouvrir le CRM" : "Voir les sauvegardes", `https://www.globaleexploretours.com/admin/${alert.last === undefined ? "crm" : "reglages/sauvegardes"}`),
  ].filter(Boolean).join("");
  try {
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send(
      { from: FROM, to: to.length ? to : [SHARED_MAILBOX], subject: alert.last === undefined ? "Le CRM ne répond pas" : alert.copied ? "Sauvegarde du CRM : à vérifier" : "La sauvegarde du CRM a échoué", html: renderEmailShell({ previewText: escapeHtml(alert.why), bodyHtml }) },
      { idempotencyKey: `sauvegarde-${key}` },
    );
    if (error) console.error("Backup alert refused", error.name, error.message);
    return !error;
  } catch (e) {
    console.error("Backup alert failed", e);
    return false;
  }
}
