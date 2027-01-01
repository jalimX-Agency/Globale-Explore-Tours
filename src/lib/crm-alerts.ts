// Server-only. The CRM sends no email itself: a header on any of its answers says that an alert is waiting
// (crm/app/Services/Alerts.php). The site then fetches it and sends it, after having answered the visitor.
import { after } from "next/server";
import { Resend } from "resend";
import { sendBackupAlert } from "./backup-alert";
import { hour } from "./backup";
import { SHARED_MAILBOX, teamMailbox } from "./client-email";
import { askCrm } from "./crm-intake";
import { emailButton, emailParagraph, escapeHtml, renderEmailShell } from "./email-templates";

const FROM = "Globale Explore Tours <noreply@globaleexploretours.com>";
const ADMIN = "https://www.globaleexploretours.com/admin";

type Alert = { key: string; kind: "error" | "passports" | "deletions" | "copies" | "export" | "backup"; count: number; at: string; to: string[]; who: string | null; what?: string; where?: string; page?: string | null };

export function passAlerts(res: Response): void {
  const signal = res.headers.get("x-crm-alert");
  if (!signal) return;
  const work = async () => {
    if (signal === "base") await sendBackupAlert({ why: "Le CRM répond, mais pas sa base de données." }, `base-${new Date().toISOString().slice(0, 10)}`);
    else await sendWaitingAlerts();
  };
  try {
    after(work);
  } catch {
    void work(); // outside of a request
  }
}

const SAID: Record<Exclude<Alert["kind"], "error">, { subject: string; did: (n: string) => string; normal: string }> = {
  passports: { subject: "Beaucoup de passeports affichés", did: (n) => `a affiché ${n} passeports en moins d'une heure.`, normal: "C'est normal pour préparer le départ d'un groupe." },
  deletions: { subject: "Plusieurs fiches supprimées", did: (n) => `a supprimé ou anonymisé ${n} fiches ou dossiers en moins d'une heure.`, normal: "C'est normal après un tri. Une fiche supprimée peut revenir d'une sauvegarde pendant 30 jours." },
  copies: { subject: "Plusieurs copies de données clients", did: (n) => `a préparé la copie des données de ${n} clients en moins d'une heure.`, normal: "Chaque copie répond en principe à la demande d'un client." },
  export: { subject: "Un grand export de données", did: (n) => `a exporté ${n} lignes en une fois.`, normal: "C'est normal pour un bilan ou pour le comptable." },
  backup: { subject: "Une sauvegarde a été téléchargée", did: () => "a téléchargé une sauvegarde complète du CRM.", normal: "Le fichier contient toutes les données, chiffrées. Il ne s'ouvre qu'avec la clé de secours." },
};

function write(a: Alert): { subject: string; preview: string; bodyHtml: string } {
  const n = a.count.toLocaleString("fr-FR");
  if (a.kind === "error") {
    const preview = `La même erreur est revenue ${n} fois aujourd'hui.`;
    return {
      subject: "Une erreur se répète dans le CRM",
      preview,
      bodyHtml: [
        emailParagraph(`<strong>${preview}</strong>`),
        emailParagraph(`Où : ${escapeHtml([a.where, a.page && `adresse ${a.page}`].filter(Boolean).join(", "))}<br>Type : ${escapeHtml(a.what ?? "")}`),
        emailParagraph(`Le détail est dans les journaux du service CRM, sur Railway, vers ${hour(a.at)}. Cette erreur ne sera plus signalée aujourd'hui.`),
      ].join(""),
    };
  }
  const { subject, did, normal } = SAID[a.kind];
  const preview = `${a.who ?? "Quelqu'un"} ${did(n)}`;
  return {
    subject,
    preview,
    bodyHtml: [
      emailParagraph(`<strong>${escapeHtml(preview)}</strong>`),
      emailParagraph(normal),
      emailParagraph("<strong>Ce n'était pas prévu ?</strong> Coupez son accès dans Réglages, puis Équipe. Si c'est votre compte, changez votre mot de passe."),
      emailButton("Voir le journal", `${ADMIN}/reglages/journal`),
    ].join(""),
  };
}

/** Whatever could not leave stays waiting in the CRM: the morning job tries again. */
export async function sendWaitingAlerts(): Promise<number> {
  if (!process.env.RESEND_API_KEY) return 0;
  const res = await askCrm("alerts", {});
  const alerts = res?.ok ? ((await res.json().catch(() => null)) as { alerts: Alert[] } | null)?.alerts ?? [] : [];
  const resend = new Resend(process.env.RESEND_API_KEY);
  const gone: string[] = [];
  for (const a of alerts) {
    const to = [...new Set(a.to.map(teamMailbox).filter((m): m is string => m !== null))];
    const { subject, preview, bodyHtml } = write(a);
    try {
      const { error } = await resend.emails.send({ from: FROM, to: to.length ? to : [SHARED_MAILBOX], subject, html: renderEmailShell({ previewText: escapeHtml(preview), bodyHtml }) }, { idempotencyKey: `alerte-${a.key}` });
      // The same alert already left with a slightly different count, from another request at the same moment.
      if (!error || error.name === "invalid_idempotent_request") gone.push(a.key);
      else console.error("CRM alert refused", error.name, error.message);
    } catch (e) {
      console.error("CRM alert failed", e);
    }
  }
  if (gone.length) await askCrm("alerts/sent", { keys: gone });
  return gone.length;
}
