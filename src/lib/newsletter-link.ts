export type NewsletterStep = "confirmer" | "desinscription";

/** The link of one subscriber. The secret sits after "#", which browsers send neither to servers nor to other sites. */
export const newsletterUrl = (language: string, step: NewsletterStep, token: string) =>
  `https://www.globaleexploretours.com/${language}/newsletter/${step}#${token}`;
