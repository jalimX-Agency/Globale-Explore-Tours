import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions, isCrmOnly } from "@/lib/auth";
import { accessEnded } from "@/lib/crm";
import { NextResponse } from "next/server";

/** An administrator whose access is still open: the cookie alone lives 8 hours, even after the access was cut. */
async function isConsoleAdmin() {
  const session = await getServerSession(authOptions);
  // A CRM-only account (e.g. an apporteur d'affaires) has a valid session but no right to the site console.
  return !!session?.user && !isCrmOnly(session) && !(await accessEnded());
}

/** For the site console's actions. */
export async function assertAdmin() {
  if (!(await isConsoleAdmin())) redirect("/admin/login");
}

/** For its routes. */
export async function requireAdmin() {
  return (await isConsoleAdmin()) ? null : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
