import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { VISIBLE_TOUR, DESTINATION_WITH_TRIPS } from "@/lib/tripVisibility";
import { isLocale, DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { fr } from "@/lib/i18n/translations/fr";
import { en } from "@/lib/i18n/translations/en";
import { es } from "@/lib/i18n/translations/es";
import { RegionPageClient } from "./RegionPageClient";
import { pageMetadata, breadcrumbJsonLd, faqJsonLd } from "@/lib/seo";

const NAV_DESTINATIONS = { fr: fr.nav.destinations, en: en.nav.destinations, es: es.nav.destinations };

function pick(locale: Locale, frText: string, enText: string, esText: string) {
  if (locale === "en") return enText || frText;
  if (locale === "es") return esText || frText;
  return frText;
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

export const revalidate = 604800; // 7 days: edits revalidate on demand (see src/lib/revalidateSite.ts)

// Pre-renders every region at build time (11 today) instead of relying on on-demand ISR —
// ahrefs found every /destinations/* page returning Vercel `x-vercel-cache: MISS` and 1-4s
// TTFB even on repeated requests seconds apart, which generateStaticParams's build-time
// prerender sidesteps entirely. Composes with `[locale]/layout.tsx`'s own
// generateStaticParams: this runs once per locale, so the actual output is regions × locales.
export async function generateStaticParams() {
  const regions = await db.destination.findMany({
    where: DESTINATION_WITH_TRIPS,
    select: { regionSlug: true },
    distinct: ["regionSlug"],
  });
  return regions.map((r) => ({ region: r.regionSlug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; region: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale, region: regionSlug } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const [rep, region] = await Promise.all([
    db.destination.findFirst({ where: { regionSlug }, select: { region: true, regionEn: true, regionEs: true } }),
    db.region.findUnique({ where: { slug: regionSlug }, select: { heading: true, headingEn: true, headingEs: true, intro: true, introEn: true, introEs: true, heroImage: true } }),
  ]);
  const label = rep ? pick(locale, rep.region, rep.regionEn, rep.regionEs) : regionSlug;
  const description = region ? pick(locale, region.intro, region.introEn, region.introEs) : undefined;
  // The region's own heading ("Voyages sur mesure en Asie") rather than its bare name — "Asie |
  // Globale Explore Tours" was too short to say what the page offers (flagged under 30 chars).
  const heading = region ? pick(locale, region.heading, region.headingEn, region.headingEs) : "";
  return pageMetadata({
    locale,
    path: `/destinations/${regionSlug}`,
    title: heading || label,
    description: description || undefined,
    image: region?.heroImage || undefined,
  });
}

export default async function RegionPage({
  params,
}: {
  params: Promise<{ locale: string; region: string }>;
}) {
  const { locale: rawLocale, region: regionSlug } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;

  const [region, destinations] = await Promise.all([
    db.region.findUnique({ where: { slug: regionSlug } }),
    db.destination.findMany({
      where: { ...DESTINATION_WITH_TRIPS, regionSlug },
      orderBy: { order: "asc" },
      select: { slug: true, name: true, nameEn: true, nameEs: true, region: true, regionEn: true, regionEs: true, heroImage: true, featured: true },
    }),
  ]);

  if (!region || destinations.length === 0) notFound();

  const [blocks, faqs, tours, allOtherDestinations, otherRegions] = await Promise.all([
    db.contentBlock.findMany({ where: { regionId: region.id }, orderBy: [{ section: "asc" }, { order: "asc" }] }),
    db.faq.findMany({ where: { regionId: region.id }, orderBy: { order: "asc" } }),
    db.tour.findMany({
      where: { ...VISIBLE_TOUR, destination: { regionSlug } },
      orderBy: [{ featured: "desc" }, { order: "asc" }],
      take: 8,
      select: TOUR_CARD_SELECT,
    }),
    db.destination.findMany({
      where: DESTINATION_WITH_TRIPS,
      distinct: ["regionSlug"],
      orderBy: [{ regionSlug: "asc" }, { order: "asc" }],
      select: { regionSlug: true, region: true, regionEn: true, regionEs: true },
    }),
    db.region.findMany({ where: { slug: { not: regionSlug } }, orderBy: { order: "asc" } }),
  ]);

  const toursWithHref = tours.map((tour) => ({
    ...tour,
    destinationSlug: tour.destination.slug,
    regionSlug: tour.destination.regionSlug,
  }));

  const regionLabelBySlug = new Map(allOtherDestinations.map((d) => [d.regionSlug, d]));
  const otherRegionItems = otherRegions
    .map((r) => {
      const rep = regionLabelBySlug.get(r.slug);
      if (!rep) return null;
      return {
        key: r.slug,
        href: `/destinations/${r.slug}`,
        label: rep.region,
        labelEn: rep.regionEn,
        labelEs: rep.regionEs,
        image: r.heroImage,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const regionLabel = pick(locale, destinations[0].region, destinations[0].regionEn, destinations[0].regionEs);
  const destinationsLabel = pick(locale, NAV_DESTINATIONS.fr, NAV_DESTINATIONS.en, NAV_DESTINATIONS.es);
  const breadcrumb = [{ label: destinationsLabel }, { label: regionLabel }];

  const faqSchema = faqJsonLd(
    faqs.map((f) => ({
      question: pick(locale, f.question, f.questionEn, f.questionEs),
      answer: pick(locale, f.answer, f.answerEn, f.answerEs),
    }))
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd(locale, breadcrumb, `/destinations/${regionSlug}`) }}
      />
      {faqSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqSchema }} />}
      <RegionPageClient
        region={region}
        regionLabel={regionLabel}
        breadcrumb={breadcrumb}
        destinations={destinations}
        blocks={blocks}
        faqs={faqs}
        tours={toursWithHref}
        otherRegions={otherRegionItems}
      />
    </>
  );
}
