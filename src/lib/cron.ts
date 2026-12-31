import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

/** Vercel signs its scheduled calls (vercel.json) with CRON_SECRET. The refusal to send back, or null. */
export function refuseCron(request: NextRequest): NextResponse | null {
  const secret = process.env.CRON_SECRET;
  if (!secret || !process.env.RESEND_API_KEY) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected) ? null : NextResponse.json({ error: "unauthorized" }, { status: 401 });
}
