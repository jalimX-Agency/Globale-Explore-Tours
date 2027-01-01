import { getServerSession } from "next-auth";
import { authOptions, hasCrmAccess, isCrmOnly } from "@/lib/auth";
import { crmFetch, CrmApiError } from "@/lib/crm";

/** Administrators only; the CRM checks it again. */
export async function refused(): Promise<Response | null> {
  const session = await getServerSession(authOptions);
  return session && hasCrmAccess(session) && !isCrmOnly(session) ? null : Response.json({ message: "Réservé aux administrateurs." }, { status: 403 });
}

/** Hands the lines to the CRM and gives its answer back, a refusal included. */
export async function passOn(request: Request, path: string): Promise<Response> {
  const no = await refused();
  if (no) return no;
  try {
    return Response.json(await crmFetch(path, { method: "POST", body: await request.json() }));
  } catch (e) {
    if (e instanceof CrmApiError) return Response.json({ message: e.status < 500 ? e.message : "Le CRM n'a pas pu traiter ce fichier." }, { status: e.status });
    if (e instanceof TypeError || e instanceof SyntaxError) return Response.json({ message: "Le CRM n'a pas répondu." }, { status: 502 });
    throw e;
  }
}
