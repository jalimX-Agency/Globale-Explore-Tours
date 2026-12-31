import { NextResponse, type NextRequest } from "next/server";
import { sendBackupAlert } from "@/lib/backup-alert";
import { refuseCron } from "@/lib/cron";
import { backupStep } from "@/lib/crm-intake";

export const maxDuration = 300;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Called every night by Vercel: the CRM's backup, one short step at a time.
export async function GET(request: NextRequest) {
  const refused = refuseCron(request);
  if (refused) return refused;

  const until = Date.now() + 240_000;
  const night = new Date().toISOString().slice(0, 10);
  let id: number | undefined;
  let silent = 0;
  while (Date.now() < until) {
    const step = await backupStep(id);
    if (!step) {
      if (++silent === 3) break;
      await wait(15_000); // a restart of the CRM takes less than that
      continue;
    }
    silent = 0;
    id = step.id;
    if (step.state === "en_cours") {
      await wait(1000);
      continue;
    }
    if (step.alert) await sendBackupAlert(step.alert, night);
    return NextResponse.json({ state: step.state }, { status: step.alert ? 502 : 200 });
  }
  await sendBackupAlert({ why: silent ? "Cette nuit, le CRM n'a pas répondu : aucune copie n'a été faite." : "La copie de cette nuit n'a pas pu finir à temps." }, night);
  return NextResponse.json({ error: "unfinished" }, { status: 502 });
}
