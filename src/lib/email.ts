import { Resend } from "resend";
import { accessMailbox, clientSender, messageHtml, teamMailbox } from "./client-email";
import type { Payout } from "./crm-types";
import { newsletterUrl } from "./newsletter-link";
import { frDay } from "./quote";
import { METHODS, money } from "./trip";
import { renderEmailShell, emailHeading, emailParagraph, emailEyebrow, emailButton, emailDetailRow, emailDetailTable, escapeHtml } from "./email-templates";

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM = "Globale Explore Tours <noreply@globaleexploretours.com>";
const ADMIN_EMAIL = "contact@globaleexploretours.com";
const BASE_URL = "https://www.globaleexploretours.com";

type Lang = "fr" | "en" | "es";

const BOOKING_CONFIRMATION_COPY: Record<Lang, {
  subject: string;
  heading: string;
  hello: (name: string) => string;
  body: string;
  tour: string;
  date: string;
  guests: string;
  closing: string;
  signature: string;
  cta: string;
}> = {
  fr: {
    subject: "Votre demande de réservation — Globale Explore Tours",
    heading: "Demande bien reçue",
    hello: (name) => `Bonjour ${name},`,
    body: "Votre demande de réservation a bien été reçue. Notre équipe vous contactera sous 24h pour confirmer les détails et le tarif final.",
    tour: "Excursion",
    date: "Date souhaitée",
    guests: "Voyageurs",
    closing: "À très vite,",
    signature: "L'équipe Globale Explore Tours",
    cta: "Découvrir nos voyages",
  },
  en: {
    subject: "Your booking request — Globale Explore Tours",
    heading: "Request received",
    hello: (name) => `Hello ${name},`,
    body: "Your booking request has been received. Our team will contact you within 24h to confirm details and final pricing.",
    tour: "Tour",
    date: "Preferred date",
    guests: "Travellers",
    closing: "Talk soon,",
    signature: "The Globale Explore Tours team",
    cta: "Browse our trips",
  },
  es: {
    subject: "Su solicitud de reserva — Globale Explore Tours",
    heading: "Solicitud recibida",
    hello: (name) => `Hola ${name},`,
    body: "Hemos recibido su solicitud de reserva. Nuestro equipo se pondrá en contacto en 24h para confirmar los detalles y el precio final.",
    tour: "Excursión",
    date: "Fecha preferida",
    guests: "Viajeros",
    closing: "Hasta pronto,",
    signature: "El equipo de Globale Explore Tours",
    cta: "Ver nuestros viajes",
  },
};

export async function sendBookingRequestConfirmation(data: {
  firstName: string;
  email: string;
  tourName?: string;
  preferredDate?: string;
  guests: number;
  language?: Lang;
  /** The text kept in the CRM ("Demande bien reçue"); the one below serves when the CRM is unreachable. */
  text?: { subject: string; message: string } | null;
}): Promise<{ subject: string; message: string } | null> {
  const lang = data.language ?? "fr";
  const t = BOOKING_CONFIRMATION_COPY[lang];
  const sent = data.text
    ? { subject: data.text.subject, message: `${data.text.message}\n\n${clientSender().signatures[lang]}` }
    : { subject: t.subject, message: [t.hello(data.firstName), t.body, `${t.closing}\n${t.signature}`].join("\n\n") };

  const rows = [
    data.tourName && emailDetailRow(t.tour, escapeHtml(data.tourName)),
    data.preferredDate && emailDetailRow(t.date, escapeHtml(data.preferredDate)),
    emailDetailRow(t.guests, String(data.guests)),
  ]
    .filter(Boolean)
    .join("");

  const parts = sent.message.split("\n\n");
  const body = `
    ${emailHeading(t.heading)}
    ${messageHtml(parts.slice(0, -1).join("\n\n"))}
    ${emailDetailTable(rows)}
    ${messageHtml(parts.at(-1)!)}
    ${emailButton(t.cta, `${BASE_URL}/${lang}/trouver-mon-voyage`)}
  `;

  const { error } = await resend.emails.send({
    from: FROM,
    to: data.email,
    replyTo: ADMIN_EMAIL,
    subject: sent.subject,
    html: renderEmailShell({ previewText: escapeHtml(sent.subject), bodyHtml: body, language: lang }),
  });
  if (error) console.error("Booking acknowledgment refused", error.name, error.message);
  return error ? null : sent;
}

export async function sendBookingNotificationToAdmin(data: {
  /** People of the team who asked for their own copy. */
  alsoTo?: string[];
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  tourName?: string;
  preferredDate?: string;
  guests: number;
  message?: string;
}) {
  const name = `${escapeHtml(data.firstName)} ${escapeHtml(data.lastName)}`;
  const rows = [
    emailDetailRow("De", name),
    emailDetailRow("E-mail", `<a href="mailto:${escapeHtml(data.email)}" style="color:#1a1a1a;">${escapeHtml(data.email)}</a>`),
    data.phone && emailDetailRow("Téléphone", `<a href="tel:${escapeHtml(data.phone)}" style="color:#1a1a1a;">${escapeHtml(data.phone)}</a>`),
    data.tourName && emailDetailRow("Excursion", escapeHtml(data.tourName)),
    data.preferredDate && emailDetailRow("Date souhaitée", escapeHtml(data.preferredDate)),
    emailDetailRow("Voyageurs", String(data.guests)),
  ]
    .filter(Boolean)
    .join("");

  const body = `
    ${emailEyebrow("Nouvelle demande")}
    ${emailHeading(name)}
    ${emailDetailTable(rows)}
    ${data.message ? emailParagraph(escapeHtml(data.message).replace(/\n/g, "<br />")) : ""}
    ${emailButton("Voir dans l'admin", `${BASE_URL}/admin/crm/demandes`)}
  `;

  await resend.emails.send({
    from: FROM,
    to: ADMIN_EMAIL,
    bcc: (data.alsoTo ?? []).map(teamMailbox).filter((m): m is string => m !== null && m !== ADMIN_EMAIL),
    subject: `Nouvelle demande de réservation — ${data.firstName} ${data.lastName}`,
    html: renderEmailShell({ previewText: `Nouvelle demande de ${name}`, bodyHtml: body }),
  });
}

export async function sendContactNotification(data: {
  name: string;
  email: string;
  subject: string;
  message: string;
}) {
  const rows = [
    emailDetailRow("De", escapeHtml(data.name)),
    emailDetailRow("E-mail", `<a href="mailto:${escapeHtml(data.email)}" style="color:#1a1a1a;">${escapeHtml(data.email)}</a>`),
    data.subject && emailDetailRow("Sujet", escapeHtml(data.subject)),
  ]
    .filter(Boolean)
    .join("");

  const body = `
    ${emailEyebrow("Nouveau message")}
    ${emailHeading(escapeHtml(data.subject || "Contact"))}
    ${emailDetailTable(rows)}
    ${emailParagraph(escapeHtml(data.message).replace(/\n/g, "<br />"))}
    ${emailButton("Voir dans l'admin", `${BASE_URL}/admin/crm/messages`)}
  `;

  await resend.emails.send({
    from: FROM,
    to: ADMIN_EMAIL,
    subject: `Nouveau message : ${data.subject || "Contact"}`,
    html: renderEmailShell({ previewText: `Nouveau message de ${escapeHtml(data.name)}`, bodyHtml: body }),
  });
}

const CONTACT_CONFIRMATION_COPY: Record<Lang, { subject: string; heading: string; hello: (name: string) => string; body: string; closing: string; signature: string }> = {
  fr: {
    subject: "Votre message a bien été reçu — Globale Explore Tours",
    heading: "Message bien reçu",
    hello: (name) => `Bonjour ${name},`,
    body: "Nous avons bien reçu votre message et nous vous répondrons dans les meilleurs délais.",
    closing: "À très vite,",
    signature: "L'équipe Globale Explore Tours",
  },
  en: {
    subject: "We've received your message — Globale Explore Tours",
    heading: "Message received",
    hello: (name) => `Hello ${name},`,
    body: "We've received your message and will get back to you as soon as possible.",
    closing: "Talk soon,",
    signature: "The Globale Explore Tours team",
  },
  es: {
    subject: "Hemos recibido su mensaje — Globale Explore Tours",
    heading: "Mensaje recibido",
    hello: (name) => `Hola ${name},`,
    body: "Hemos recibido su mensaje y le responderemos lo antes posible.",
    closing: "Hasta pronto,",
    signature: "El equipo de Globale Explore Tours",
  },
};

export async function sendContactConfirmation(data: { name: string; email: string; language?: Lang }) {
  const lang = data.language ?? "fr";
  const t = CONTACT_CONFIRMATION_COPY[lang];

  const body = `
    ${emailHeading(t.heading)}
    ${emailParagraph(t.hello(escapeHtml(data.name)))}
    ${emailParagraph(t.body)}
    ${emailParagraph(`${t.closing}<br />${t.signature}`)}
  `;

  await resend.emails.send({
    from: FROM,
    to: data.email,
    subject: t.subject,
    html: renderEmailShell({ previewText: t.body, bodyHtml: body, language: lang }),
  });
}

const NEWSLETTER_COPY: Record<Lang, Record<"pending" | "confirmed", { subject: string; heading: string; body: string; cta: string; note: string }>> = {
  fr: {
    pending: {
      subject: "Confirmez votre inscription",
      heading: "Encore un clic",
      body: "Vous avez demandé à recevoir nos meilleures adresses de voyage. Il reste une étape : confirmer que cette adresse est bien la vôtre.",
      cta: "Confirmer mon inscription",
      note: "Vous n'avez rien demandé ? Ignorez cet email : sans confirmation, votre adresse est effacée après 30 jours.",
    },
    confirmed: {
      subject: "Votre adresse est déjà inscrite",
      heading: "Déjà sur la liste",
      body: "Quelqu'un, sans doute vous, vient de demander à recevoir nos meilleures adresses de voyage. Votre adresse est déjà inscrite : vous n'avez rien à faire.",
      cta: "Trouver mon voyage",
      note: "Vous ne voulez plus les recevoir ?",
    },
  },
  en: {
    pending: {
      subject: "Confirm your sign-up",
      heading: "One more click",
      body: "You asked to receive our best travel addresses. One step is left: confirming that this address is yours.",
      cta: "Confirm my sign-up",
      note: "Didn't ask for this? Ignore this email: without confirmation, your address is erased after 30 days.",
    },
    confirmed: {
      subject: "You are already signed up",
      heading: "Already on the list",
      body: "Someone, probably you, just asked to receive our best travel addresses. Your address is already on the list, so there is nothing to do.",
      cta: "Find my trip",
      note: "No longer want to receive them?",
    },
  },
  es: {
    pending: {
      subject: "Confirme su suscripción",
      heading: "Un clic más",
      body: "Ha pedido recibir nuestras mejores direcciones de viaje. Falta un paso: confirmar que esta dirección es suya.",
      cta: "Confirmar mi suscripción",
      note: "¿No ha pedido nada? Ignore este correo: sin confirmación, su dirección se borra a los 30 días.",
    },
    confirmed: {
      subject: "Ya está en la lista",
      heading: "Ya está en la lista",
      body: "Alguien, seguramente usted, acaba de pedir nuestras mejores direcciones de viaje. Su dirección ya está en la lista: no tiene que hacer nada.",
      cta: "Encontrar mi viaje",
      note: "¿Ya no quiere recibirlas?",
    },
  },
};

const UNSUBSCRIBE: Record<Lang, string> = { fr: "Se désinscrire", en: "Unsubscribe", es: "Darse de baja" };

/** To confirm an address, or to say it already was. False when the email did not leave. */
export async function sendNewsletterEmail(data: { email: string; language: Lang; confirmed: boolean; token: string }): Promise<boolean> {
  const { language } = data;
  const t = NEWSLETTER_COPY[language][data.confirmed ? "confirmed" : "pending"];
  const leave = `<a href="${newsletterUrl(language, "desinscription", data.token)}" style="color:#5c5c5c;">${UNSUBSCRIBE[language]}</a>`;
  const { error } = await resend.emails.send({
    from: FROM,
    to: data.email,
    replyTo: ADMIN_EMAIL,
    subject: t.subject,
    html: renderEmailShell({
      previewText: t.body,
      language,
      bodyHtml: `
    ${emailHeading(t.heading)}
    ${emailParagraph(t.body)}
    ${emailButton(t.cta, data.confirmed ? `${BASE_URL}/${language}/trouver-mon-voyage` : newsletterUrl(language, "confirmer", data.token))}
    <div style="height:20px;"></div>
    ${emailParagraph(data.confirmed ? `${t.note} ${leave}` : t.note)}
  `,
    }),
  });
  if (error) console.error("Newsletter email refused", error.name, error.message);
  return !error;
}

/** The link that lets someone of the team choose their password. False when the email did not leave. */
export type Invite = { email: string; name: string; token: string; first: boolean; /** How long the link works. */ hours: number };

export async function sendAccessEmail(data: Invite): Promise<boolean> {
  const to = accessMailbox(data.email);
  if (!to) return false;
  const body = data.first
    ? "Votre accès au CRM de Globale Explore Tours est prêt. Il reste à choisir votre mot de passe."
    : "Voici un lien pour choisir un nouveau mot de passe. L'ancien marche encore tant que vous ne l'avez pas changé.";
  const { error } = await resend.emails.send({
    from: FROM,
    to,
    replyTo: ADMIN_EMAIL,
    subject: data.first ? "Votre accès au CRM" : "Choisissez un nouveau mot de passe",
    html: renderEmailShell({
      previewText: body,
      bodyHtml: `
    ${emailHeading(`Bonjour ${escapeHtml(data.name)}`)}
    ${emailParagraph(body)}
    ${emailButton("Choisir mon mot de passe", `${BASE_URL}/admin/acces#${data.token}`)}
    <div style="height:20px;"></div>
    ${emailParagraph(`Ce lien est personnel, valable ${data.hours >= 48 ? `${Math.round(data.hours / 24)} jours` : `${data.hours} heure${data.hours > 1 ? "s" : ""}`}, et ne sert qu'une fois.${data.first ? "" : " Vous n'avez rien demandé ? Ne faites rien : votre mot de passe ne change pas."}`)}
  `,
    }),
  });
  if (error) console.error("Access email refused", error.name, error.message);
  return !error;
}

/** The code of one login, for whoever chose email as their second step. */
export type LoginCode = { email: string; name: string; code: string; minutes: number };

export async function sendLoginCodeEmail(data: LoginCode): Promise<boolean> {
  const to = accessMailbox(data.email);
  if (!to) return false;
  const code = `${data.code.slice(0, 3)} ${data.code.slice(3)}`;
  const { error } = await resend.emails.send({
    from: FROM,
    to,
    replyTo: ADMIN_EMAIL,
    subject: `${code}, votre code de connexion`,
    html: renderEmailShell({
      previewText: `Il marche ${data.minutes} minutes, une seule fois.`,
      bodyHtml: `
    ${emailHeading(`Bonjour ${escapeHtml(data.name)}`)}
    ${emailParagraph("Votre code pour entrer dans le CRM de Globale Explore Tours :")}
    <div style="margin:0 0 20px;padding:16px;background:#f4f1f0;border-radius:8px;text-align:center;font-size:32px;line-height:1.2;letter-spacing:6px;color:#1a1a1a;">${code}</div>
    ${emailParagraph(`Il marche ${data.minutes} minutes, une seule fois.`)}
    ${emailParagraph("<strong>Ce n'était pas vous ?</strong> Quelqu'un connaît votre mot de passe : changez-le. Ne donnez ce code à personne, même à un collègue.")}
  `,
    }),
  });
  if (error) console.error("Login code email refused", error.name, error.message);
  return !error;
}

/** A change of access is always told to the person it concerns, at the old address too. */
export async function sendAccountChangeEmail(data: { to: string[]; name: string; by: string; email?: boolean; role?: boolean; reset?: boolean }): Promise<boolean> {
  const to = data.to.map(accessMailbox).filter((a): a is string => a !== null);
  if (!to.length) return false;
  const by = escapeHtml(data.by);
  const what = data.reset
    ? `${by} a effacé votre double vérification. Vous la ferez de nouveau à votre prochaine connexion.`
    : `${by} a changé ${[data.email && "l'email avec lequel vous vous connectez", data.role && "votre rôle"].filter(Boolean).join(" et ")}. Reconnectez-vous pour continuer.`;
  const { error } = await resend.emails.send({
    from: FROM,
    to,
    replyTo: ADMIN_EMAIL,
    subject: "Votre accès au CRM a changé",
    html: renderEmailShell({
      previewText: what,
      bodyHtml: [emailHeading(`Bonjour ${escapeHtml(data.name)}`), emailParagraph(what), emailParagraph(`<strong>Vous n'êtes pas au courant ?</strong> Appelez ${by} tout de suite.`)].join(""),
    }),
  });
  if (error) console.error("Account email refused", error.name, error.message);
  return !error;
}

/** Tells an apporteur what was just paid to them. `access`: they can read it in the CRM too. */
export async function sendCommissionEmail(data: { name: string; email: string; payout: Payout; access: boolean }): Promise<boolean> {
  const to = teamMailbox(data.email);
  if (!to) return false;
  const { payout } = data;
  const total = money(payout.amount_cents);
  const how = METHODS.find((m) => m.value === payout.method)!.label.toLowerCase();
  const rows = payout.trips.map((t) => emailDetailRow(escapeHtml([t.client, t.destination].filter(Boolean).join(", ")), money(t.amount_cents)));
  const { error } = await resend.emails.send({
    from: FROM,
    to,
    replyTo: ADMIN_EMAIL,
    subject: `Vos commissions : ${total}`,
    html: renderEmailShell({
      previewText: `${total} versés le ${frDay(payout.paid_on)}`,
      bodyHtml: `
    ${emailHeading(`Bonjour ${escapeHtml(data.name)}`)}
    ${emailParagraph(`Nous vous avons versé ${total} le ${frDay(payout.paid_on)} (${how}).`)}
    ${emailDetailTable(rows.join("") + emailDetailRow("Total", `<strong>${total}</strong>`))}
    ${data.access ? emailButton("Voir mes commissions", `${BASE_URL}/admin/crm/commissions`) : ""}
  `,
    }),
  });
  if (error) console.error("Commission email refused", error.name, error.message);
  return !error;
}
