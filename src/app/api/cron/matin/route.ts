import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { morningList } from "@/lib/crm-intake";
import { sendMorningEmails } from "@/lib/morning-email";

export const maxDuration = 60;

// Called every morning by Vercel (vercel.json), which signs its call with CRON_SECRET.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !process.env.RESEND_API_KEY) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const list = await morningList();
  if (!list) return NextResponse.json({ error: "CRM unreachable" }, { status: 502 });
  const result = await sendMorningEmails(list.date, list.people);
  return NextResponse.json(result, { status: result.failed ? 502 : 200 });
}
