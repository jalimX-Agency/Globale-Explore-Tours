import type { Metadata } from "next";
import { db } from "@/lib/db";
import { VISIBLE_TOUR } from "@/lib/tripVisibility";
import { getTestimonials } from "@/lib/testimonials";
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

const TOUR_CARD_SELECT = {
  slug: true,
  name: true,
  nameEn: true,
  nameEs: true,
  tagline: true,
  taglineEn: true,
  taglineEs: true,
  price: true,
  originalPrice: true,
  currency: true,
  duration: true,
  durationEn: true,
  durationEs: true,
  theme: true,
  image: true,
  format: true,
  destination: { select: { slug: true, regionSlug: true } },
} as const;

export default async function ExperienceTypesPage() {
  const [tours, experienceTypes, testimonials] = await Promise.all([
    db.tour.findMany({
      where: VISIBLE_TOUR,
      orderBy: [{ featured: "desc" }, { order: "asc" }],
      take: 8,
      select: TOUR_CARD_SELECT,
    }),
    db.experienceType.findMany({
      where: { parentId: null }, // sub-pages surface only via their parent's own page, not this hub
      orderBy: { order: "asc" },
      select: {
        slug: true,
        kind: true,
        cardImage: true,
        cardTitle: true,
        cardTitleEn: true,
        cardTitleEs: true,
        cardDescription: true,
        cardDescriptionEn: true,
        cardDescriptionEs: true,
      },
    }),
    getTestimonials(),
  ]);

  const toursWithHref = tours.map((tour) => ({
    ...tour,
    destinationSlug: tour.destination?.slug,
    regionSlug: tour.destination?.regionSlug,
  }));

  return <ExperiencesPageClient tours={toursWithHref} experienceTypes={experienceTypes} testimonials={testimonials} />;
}
