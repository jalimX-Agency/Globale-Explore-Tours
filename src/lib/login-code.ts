// Server-only: asks the CRM for the code of a login in progress and emails it. The code never goes to the browser.
import type { CodeSent } from "./account";
import { askCrm } from "./crm-intake";
import { sendLoginCodeEmail, type LoginCode } from "./email";

export async function mailCode(ticket: string): Promise<CodeSent> {
  const res = await askCrm("access/code", { ticket: String(ticket) }, 8000);
  if (!res || res.status >= 500) return { error: "Le CRM ne répond pas. Réessayez dans un instant." };
  const data = (await res.json().catch(() => ({}))) as Partial<LoginCode> & { message?: string };
  if (!res.ok || !data.code) return { error: data.message ?? "Réessayez.", restart: res.status === 410 };
  const sent = await sendLoginCodeEmail(data as LoginCode).catch((e) => {
    console.error("Login code email failed", e instanceof Error ? e.message : e);
    return false;
  });
  return sent ? {} : { error: "L'email n'est pas parti. Demandez un nouveau code dans un instant." };
}
