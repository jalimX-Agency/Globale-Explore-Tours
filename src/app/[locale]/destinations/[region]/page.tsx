import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getDestinations, getRegions, getRegionTours, getVisibleDestinations, toCard } from "@/lib/siteData";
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

export const revalidate = 604800; // 7 days: edits revalidate on demand (see src/lib/revalidateSite.ts)

// Pre-renders every region at build time (11 today) instead of relying on on-demand ISR —
// ahrefs found every /destinations/* page returning Vercel `x-vercel-cache: MISS` and 1-4s
// TTFB even on repeated requests seconds apart, which generateStaticParams's build-time
// prerender sidesteps entirely. Composes with `[locale]/layout.tsx`'s own
// generateStaticParams: this runs once per locale, so the actual output is regions × locales.
export async function generateStaticParams() {
  const regions = new Set((await getVisibleDestinations()).map((d) => d.regionSlug));
  return [...regions].map((region) => ({ region }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; region: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale, region: regionSlug } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const [allDestinations, regions] = await Promise.all([getDestinations(), getRegions()]);
  const rep = allDestinations.find((d) => d.regionSlug === regionSlug);
  const region = regions.find((r) => r.slug === regionSlug);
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

  const [regions, visibleDestinations] = await Promise.all([getRegions(), getVisibleDestinations()]);
  const regionRow = regions.find((r) => r.slug === regionSlug);
  const destinations = visibleDestinations
    .filter((d) => d.regionSlug === regionSlug)
    .map(({ slug, name, nameEn, nameEs, region, regionEn, regionEs, heroImage, featured }) => ({
      slug, name, nameEn, nameEs, region, regionEn, regionEs, heroImage, featured,
    }));

  if (!regionRow) notFound();
  // No visible trip in this region for now (all hidden): blog posts and old links still point here,
  // so it hands over to the trip finder. Temporary, since the region comes back with its trips.
  if (destinations.length === 0) redirect(`/${locale}/trouver-mon-voyage`);
  const { blocks: blocks, faqs, ...region } = regionRow;

  const toursWithHref = (await getRegionTours(regionSlug)).slice(0, 8).map(toCard);
  const otherRegions = regions.filter((r) => r.slug !== regionSlug);
  const regionLabelBySlug = new Map(visibleDestinations.map((d) => [d.regionSlug, d]));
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
