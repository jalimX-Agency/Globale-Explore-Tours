"use server";

import { createHash } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { askCrm } from "@/lib/crm-intake";
import { sendNewsletterEmail } from "@/lib/email";
import { getClientIp } from "@/lib/rate-limit";

const signup = z.object({
  email: z.string().trim().email().max(254),
  language: z.enum(["fr", "en", "es"]),
  consent: z.string().max(255),
});

export type SignupResult = "sent" | "invalid" | "busy" | "failed";

/** "sent" says the same to everyone: whether an address is already on the list is told in its mailbox only. */
export async function subscribe(raw: z.input<typeof signup>, honeypot: string): Promise<SignupResult> {
  if (honeypot) return "sent";
  const parsed = signup.safeParse(raw);
  if (!parsed.success) return "invalid";
  const { email, language, consent } = parsed.data;

  // The CRM counts the tries itself, so a signup never wakes the website database.
  const visitor = createHash("sha256").update(await getClientIp()).digest("hex");
  const res = await askCrm("newsletter", { email, language, consent_text: consent, visitor });
  if (res?.status === 429) return "busy";
  if (res?.status === 422) return "invalid";
  if (!res?.ok) return "failed";

  const answer = (await res.json()) as { mail: boolean; status: string; token: string };
  if (!answer.mail) return "sent";
  const sent = await sendNewsletterEmail({ email, language, token: answer.token, confirmed: answer.status === "confirmed" }).catch(() => false);
  if (!sent) return "failed";
  after(() => askCrm("newsletter/sent", { token: answer.token }));
  return "sent";
}

export type Subscription = { email: string; status: "confirmed" | "pending" | "unsubscribed" };
export type SubscriptionResult = Subscription | "unknown" | "failed";

/** From the link in the email. "unknown": the address is no longer kept, or the link is incomplete. */
export async function subscription(token: string, action: "find" | "confirm" | "unsubscribe"): Promise<SubscriptionResult> {
  if (typeof token !== "string" || !/^\w{20,64}$/.test(token)) return "unknown";
  if (!["find", "confirm", "unsubscribe"].includes(action)) return "unknown";
  const res = await askCrm(`newsletter/${action}`, { token });
  if (res?.status === 404) return "unknown";
  return res?.ok ? ((await res.json()) as Subscription) : "failed";
}
