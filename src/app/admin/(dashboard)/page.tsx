import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, hasCrmAccess } from "@/lib/auth";

// /admin has no content of its own: the CRM overview is the primary dashboard, and the public-website
// console (regions, tours, blog…) lives under "Site web public". Accounts without a CRM login keep
// landing on the website console.
export default async function AdminIndexPage() {
  const session = await getServerSession(authOptions);
  redirect(hasCrmAccess(session) ? "/admin/crm" : "/admin/site");
}
