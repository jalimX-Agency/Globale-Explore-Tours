"use server";

import { randomUUID } from "crypto";
import { after } from "next/server";
import { acknowledged, flushToCrm, QUEUE_PREFIX, requestPayload, sendToCrm } from "@/lib/crm-intake";
import { db } from "@/lib/db";
import { sendBookingRequestConfirmation, sendBookingNotificationToAdmin } from "@/lib/email";
import { checkRateLimit } from "@/lib/rate-limit";
import { getTours } from "@/lib/siteData";
import { bookingServerSchema, type BookingServerValues } from "./schema";

export async function submitBooking(raw: BookingServerValues, honeypot: string) {
  // A filled honeypot means a bot — pretend success without touching the database, so the
  // bot gets no signal that anything was rejected.
  if (honeypot) return { ok: true as const };

  // 5 requests per 10 minutes per IP — generous for a genuine traveler, tight enough to stop
  // a scripted flood (this form writes to the DB and fires two emails per submission).
  const allowed = await checkRateLimit("booking", 5, 10 * 60 * 1000);
  if (!allowed) throw new Error("Trop de demandes envoyées récemment. Merci de réessayer dans quelques minutes.");

  const values = bookingServerSchema.parse(raw);

  // From the shared cache, and optional: the request must reach the CRM even with the database down.
  const tour = values.tourId ? (await getTours().catch(() => [])).find((t) => t.id === values.tourId) : undefined;
  const preferredDate = values.preferredDate ? new Date(values.preferredDate) : null;
  const request = {
    firstName: values.firstName,
    lastName: values.lastName,
    email: values.email,
    phone: values.phone,
    preferredDate,
    guests: values.guests,
    children: values.children,
    duration: values.duration,
    budget: values.budget,
    destinationsInterest: values.destinationsInterest,
    hearAboutUs: values.hearAboutUs,
    message: values.message,
    language: values.language,
  };

  const tourName = tour ? pick(values.language, tour.name, tour.nameEn, tour.nameEs) : undefined;
  // Kept in the CRM; here only if it could not be reached.
  const id = `${QUEUE_PREFIX}${randomUUID()}`;
  const payload = requestPayload(id, request, tour?.name, { tourLabel: tourName });
  const crm = await sendToCrm("requests", payload);
  if (crm) after(() => flushToCrm());
  else await db.booking.create({ data: { ...request, id, tourId: tour?.id } });

  const preferredDateLabel = preferredDate?.toLocaleDateString(values.language);

  // Notification emails are best-effort — a failed send must never make the customer think
  // their request was lost when it's already safely stored.
  await Promise.allSettled([
    sendBookingRequestConfirmation({
      firstName: values.firstName,
      email: values.email,
      tourName,
      preferredDate: preferredDateLabel,
      guests: values.guests,
      language: values.language,
      text: crm?.acknowledgment,
    }).then((sent) => {
      if (sent && crm) after(() => acknowledged(payload.uid, sent));
    }),
    sendBookingNotificationToAdmin({
      alsoTo: crm?.notify,
      firstName: values.firstName,
      lastName: values.lastName,
      email: values.email,
      phone: values.phone,
      tourName,
      preferredDate: preferredDateLabel,
      guests: values.guests,
      message: [
        values.message,
        values.duration && `Durée souhaitée : ${values.duration}`,
        values.budget && `Budget par personne : ${values.budget}`,
        values.destinationsInterest && `Destinations d'intérêt : ${values.destinationsInterest}`,
        values.hearAboutUs && `Connu via : ${values.hearAboutUs}`,
      ]
        .filter(Boolean)
        .join("\n"),
    }),
  ]);

  return { ok: true as const };
}

function pick(locale: string, fr: string, en: string, es: string) {
  if (locale === "en") return en || fr;
  if (locale === "es") return es || fr;
  return fr;
}
