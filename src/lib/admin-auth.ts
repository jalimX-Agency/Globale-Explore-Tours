import { getServerSession } from "next-auth";
import { authOptions, isCrmOnly } from "@/lib/auth";
import { NextResponse } from "next/server";

export async function requireAdmin() {
  const session = await getServerSession(authOptions);
  // A CRM-only account (e.g. an apporteur d'affaires) has a valid session but no right to the site console.
  if (!session?.user || isCrmOnly(session)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}
