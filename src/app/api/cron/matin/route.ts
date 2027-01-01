import { NextResponse, type NextRequest } from "next/server";
import { sendBackupAlert } from "@/lib/backup-alert";
import { sendWaitingAlerts } from "@/lib/crm-alerts";
import { refuseCron } from "@/lib/cron";
import { morningList } from "@/lib/crm-intake";
import { sendMorningEmails } from "@/lib/morning-email";

export const maxDuration = 60;

// Called every morning by Vercel. The site also notices what a CRM that is down cannot say itself.
export async function GET(request: NextRequest) {
  const refused = refuseCron(request);
  if (refused) return refused;

  const list = await morningList();
  const today = new Date().toISOString().slice(0, 10);
  if (!list) {
    await sendBackupAlert({ why: "Ce matin, le CRM n'a pas répondu au site." }, `muet-${today}`);
    return NextResponse.json({ error: "CRM unreachable" }, { status: 502 });
  }
  if (list.backup) await sendBackupAlert(list.backup, `manquee-${today}`);
  await sendWaitingAlerts(); // what could not leave the day before
  const result = await sendMorningEmails(list.date, list.people);
  return NextResponse.json(result, { status: result.failed ? 502 : 200 });
}
