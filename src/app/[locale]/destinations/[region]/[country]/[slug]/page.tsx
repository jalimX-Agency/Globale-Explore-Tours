import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getDestinations, getGuides, getHiddenTours, getRegionTours, getTour as getTourRow, getTours, toCard } from "@/lib/siteData";
import { isLocale, DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { fr } from "@/lib/i18n/translations/fr";
import { en } from "@/lib/i18n/translations/en";
import { es } from "@/lib/i18n/translations/es";
import { JourneyTripPageClient } from "./JourneyTripPageClient";
import { StandardTripPageClient } from "@/components/get/StandardTripPageClient";
import { pageMetadata, breadcrumbJsonLd, touristTripJsonLd, faqJsonLd, SITE_URL } from "@/lib/seo";
import { TravelGuides } from "@/components/get/TravelGuides";
import { TripIncludes } from "@/components/get/TripIncludes";
import { FaqAccordion } from "@/components/get/FaqAccordion";
import { TRIP_FAQS } from "@/lib/tripFaqs";

const NAV_DESTINATIONS = { fr: fr.nav.destinations, en: en.nav.destinations, es: es.nav.destinations };

function pick(locale: Locale, frText: string, enText: string, esText: string) {
  if (locale === "en") return enText || frText;
  if (locale === "es") return esText || frText;
  return frText;
}

// Below this, a trip page backfills its "similar trips" list from the wider region — see the
// call site for why.
const MIN_SIMILAR_TOURS = 3;

export const revalidate = 604800; // 7 days: edits revalidate on demand (see src/lib/revalidateSite.ts)

// Pre-renders every trip at build time (337 today) instead of relying on on-demand ISR — same
// rationale as the region/country pages above. Generates the full {region, country, slug}
// triple itself (the "bottom-up" pattern) rather than composing with the parent's
// generateStaticParams — composition silently produced zero paths for this route in testing.
export async function generateStaticParams() {
  const tours = await getTours();
  return tours.map((t) => ({ region: t.destination.regionSlug, country: t.destination.slug, slug: t.slug }));
}

type TripParams = { region: string; country: string; slug: string };

/** The trip at this URL, or null when there is none (wrong path, unknown or hidden trip). */
async function getTour({ region, country, slug }: TripParams) {
  const destination = (await getDestinations()).find((d) => d.slug === country && d.regionSlug === region);
  if (!destination) return null;
  const listed = (await getRegionTours(region)).some((t) => t.slug === slug && t.destinationId === destination.id);
  const tour = listed ? await getTourRow(slug) : null;
  return tour && { ...tour, destination };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; region: string; country: string; slug: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale, region: regionSlug, country, slug } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const tour = await getTour({ region: regionSlug, country, slug });
  if (!tour) return { title: "Trip" };
  const description = pick(locale, tour.description, tour.descriptionEn, tour.descriptionEs) || pick(locale, tour.tagline, tour.taglineEn, tour.taglineEs);
  return pageMetadata({
    locale,
    path: `/destinations/${regionSlug}/${country}/${slug}`,
    title: pick(locale, tour.name, tour.nameEn, tour.nameEs),
    description: description || undefined,
    image: tour.image || undefined,
  });
}

export default async function TripPage({
  params,
}: {
  params: Promise<{ locale: string; region: string; country: string; slug: string }>;
}) {
  const { locale: rawLocale, region: regionSlug, country, slug } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;

  const tour = await getTour({ region: regionSlug, country, slug });
  if (!tour) {
    // A hidden trip keeps its URL alive as a permanent redirect to its destination, so the search
    // value it earned moves to a live page instead of ending in a 404.
    const hidden = (await getHiddenTours()).some((t) => t.slug === slug && t.destination.slug === country && t.destination.regionSlug === regionSlug);
    if (hidden) permanentRedirect(`/${locale}/destinations/${regionSlug}/${country}`);
    notFound();
  }

  const regionTours = await getRegionTours(regionSlug);
  const sameDestinationTours = regionTours.filter((t) => t.destinationId === tour.destinationId && t.id !== tour.id).slice(0, 6);

  // Most destinations carry only 1 trip today, which left this section — and every internal
  // link it provides — empty: a site crawl audit (2026-09-08) flagged dozens of those trip
  // pages as reachable from exactly one internal link (their destination hub) as a result.
  // Backfilling from the wider region gives every trip page real "similar trips" links again
  // without waiting on new trip content.
  const similarTours =
    sameDestinationTours.length >= MIN_SIMILAR_TOURS
      ? sameDestinationTours
      : [
          ...sameDestinationTours,
          ...regionTours.filter((t) => t.destinationId !== tour.destinationId).slice(0, 6 - sameDestinationTours.length),
        ];

  // The destination's travel guides: the blog posts link to the trips, and this links back, so
  // a visitor (or crawler) landing on a trip reaches the guides that help them decide.
  const guides = (await getGuides(tour.destination.slug, tour.destination.name)).slice(0, 6);

  const regionLabel = pick(locale, tour.destination.region, tour.destination.regionEn, tour.destination.regionEs);
  const countryLabel = pick(locale, tour.destination.name, tour.destination.nameEn, tour.destination.nameEs);
  const tripLabel = pick(locale, tour.name, tour.nameEn, tour.nameEs);
  const destinationsLabel = pick(locale, NAV_DESTINATIONS.fr, NAV_DESTINATIONS.en, NAV_DESTINATIONS.es);

  const similarToursWithHref = similarTours.map(toCard);

  const breadcrumb = [
    { label: destinationsLabel },
    { label: regionLabel, href: `/destinations/${regionSlug}` },
    { label: countryLabel, href: `/destinations/${regionSlug}/${country}` },
    { label: tripLabel },
  ];

  const tripDescription =
    pick(locale, tour.description, tour.descriptionEn, tour.descriptionEs) || pick(locale, tour.tagline, tour.taglineEn, tour.taglineEs);
  const stopNames =
    tour.format === "journey"
      ? tour.chapters.map((c) => pick(locale, c.title, c.titleEn, c.titleEs))
      : tour.itineraryDays.map((d) => pick(locale, d.location, d.locationEn, d.locationEs));
  // Consecutive days in the same place collapse to one stop; empty locations are dropped.
  const stops = stopNames.filter((stop, i) => stop && stop !== stopNames[i - 1]);
  const tripSchema = touristTripJsonLd({
    locale,
    name: tripLabel,
    description: tripDescription || undefined,
    image: tour.image || undefined,
    url: `${SITE_URL}/${locale}/destinations/${regionSlug}/${country}/${slug}`,
    price: tour.price || undefined,
    currency: tour.currency,
    travelerTypes: tour.travelerTypes,
    stops,
    destinationName: countryLabel,
  });

  const tripFaqs = TRIP_FAQS[tour.slug] ?? [];
  const faqSchema = faqJsonLd(
    tripFaqs.map((f) => ({ question: pick(locale, f.question, f.questionEn, f.questionEs), answer: pick(locale, f.answer, f.answerEn, f.answerEs) }))
  );

  // Shown inside the trip template, above the similar trips.
  const beforeSimilar = (
    <>
      <TripIncludes includes={tour.includes} includesEn={tour.includesEn} includesEs={tour.includesEs} />
      <FaqAccordion faqs={tripFaqs} />
      <TravelGuides
        title={pick(locale, fr.destinationsPage.travelGuides, en.destinationsPage.travelGuides, es.destinationsPage.travelGuides).replace("{place}", countryLabel)}
        guides={guides}
      />
    </>
  );

  const schemas = (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd(locale, breadcrumb, `/destinations/${regionSlug}/${country}/${slug}`) }}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: tripSchema }} />
      {faqSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqSchema }} />}
    </>
  );

  if (tour.format === "journey") {
    return (
      <>
        {schemas}
        <JourneyTripPageClient
          tour={tour}
          countryLabel={countryLabel}
          chapters={tour.chapters}
          similarTours={similarToursWithHref}
          breadcrumb={breadcrumb}
          beforeSimilar={beforeSimilar}
        />
      </>
    );
  }

  return (
    <>
      {schemas}
      <StandardTripPageClient
        tour={tour}
        countryLabel={countryLabel}
        sections={tour.sections}
        hotels={tour.hotels}
        similarTours={similarToursWithHref}
        breadcrumb={breadcrumb}
        beforeSimilar={beforeSimilar}
      />
    </>
  );
}
