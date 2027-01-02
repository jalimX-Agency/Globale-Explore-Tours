import { readFile } from "node:fs/promises";
import path from "node:path";
import { getServerSession } from "next-auth";
import { NextResponse, type NextRequest } from "next/server";
import { authOptions, isCrmOnly } from "@/lib/auth";

/** The guide of the person's role. Signed in only: its pictures show the inside of the CRM. */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.redirect(new URL("/admin/login", req.url));
  const name = isCrmOnly(session) ? "Guide apporteur.pdf" : "Guide direction.pdf";
  const file = await readFile(path.join(process.cwd(), "docs", "guides", name));
  return new NextResponse(new Uint8Array(file), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${name}"`, "cache-control": "private, no-store" },
  });
}
