import { crmFetch, CrmApiError } from "@/lib/crm";
import { frDate } from "@/lib/crm-types";
import { newsletterUrl } from "@/lib/newsletter-link";

type Row = { email: string; language: string; confirmed_at: string; token: string };

// A spreadsheet runs a cell that starts like a formula; the visitor chose this text.
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;

/** The confirmed addresses, for Excel or a mailing tool. The CRM checks who asks and logs it. */
export async function GET() {
  try {
    const { data } = await crmFetch<{ data: Row[] }>("/newsletter/export");
    const lines = [
      ["Email", "Langue", "Confirmé le", "Lien de désinscription"],
      ...data.map((r) => [r.email, r.language, frDate(r.confirmed_at), newsletterUrl(r.language, "desinscription", r.token)]),
    ];
    const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
    return new Response("\ufeff" + lines.map((l) => l.map(cell).join(";")).join("\r\n"), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="abonnes-${day}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (!(e instanceof CrmApiError) && !(e instanceof TypeError)) throw e;
    const refused = e instanceof CrmApiError && e.status === 403;
    return new Response(refused ? "Réservé aux administrateurs." : "L'export n'a pas abouti. Réessayez.", { status: refused ? 403 : 502 });
  }
}
