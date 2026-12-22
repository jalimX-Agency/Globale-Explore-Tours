import type { Metadata } from "next";
import { getChrome, getTestimonials, getTours, toCard } from "@/lib/siteData";
import { isLocale, DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { ExperiencesPageClient } from "./ExperiencesPageClient";
import { pageMetadata } from "@/lib/seo";

const META = {
  fr: { title: "Nos expériences de voyage", description: "Trouvez le voyage qui vous ressemble — par qui voyage, ce que vous voulez faire, ou comment vous voulez voyager." },
  en: { title: "Our travel experiences", description: "Find the trip that's really you — by who's travelling, what you want to do, or how you want to travel." },
  es: { title: "Nuestras experiencias de viaje", description: "Encuentre el viaje que se le parece — por quién viaja, qué desea hacer, o cómo desea viajar por el mundo." },
} as const satisfies Record<Locale, { title: string; description: string }>;

export const revalidate = 604800; // 7 days: edits revalidate on demand (see src/lib/revalidateSite.ts)

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  return pageMetadata({ locale, path: "/experience-types", ...META[locale] });
}

export default async function ExperienceTypesPage() {
  // The menu entries are exactly what this hub lists: top-level pages only.
  const [tours, { experienceTypes }, testimonials] = await Promise.all([getTours(), getChrome(), getTestimonials()]);
  const toursWithHref = tours.slice(0, 8).map(toCard);

  return <ExperiencesPageClient tours={toursWithHref} experienceTypes={experienceTypes} testimonials={testimonials} />;
}
