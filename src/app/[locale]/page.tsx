import { getExperienceTypes, getRegions, getTestimonials, getTours, getVisibleDestinations } from "@/lib/siteData";
import { homeFaqs } from "@/lib/homeFaq";
import { faqJsonLd } from "@/lib/seo";
import { isLocale, DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { Hero } from "@/components/get/Hero";
import { Mission } from "@/components/get/Mission";
import { Testimonials } from "@/components/get/Testimonials";
import { TravelerTypes } from "@/components/get/TravelerTypes";
import { FeaturedTours } from "@/components/get/FeaturedTours";
import { OurApproach } from "@/components/get/OurApproach";
import { TrustStrip } from "@/components/get/TrustStrip";
import { ClosingCta } from "@/components/get/ClosingCta";
import { FaqAccordion } from "@/components/get/FaqAccordion";

export const revalidate = 604800; // 7 days: edits revalidate on demand (see src/lib/revalidateSite.ts)

function pick(locale: Locale, frText: string, enText: string, esText: string) {
  if (locale === "en") return enText || frText;
  if (locale === "es") return esText || frText;
  return frText;
}

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;

  const [allExperienceTypes, testimonials, destinations, regions, tours] = await Promise.all([
    getExperienceTypes(),
    getTestimonials(),
    getVisibleDestinations(),
    getRegions(),
    getTours(),
  ]);
  const experienceTypes = allExperienceTypes.filter((e) => e.kind === "who" && !e.parentId);
  const travelerTypeCards = experienceTypes.map((e) => ({
    key: e.slug,
    href: `/experience-types/${e.slug}`,
    image: e.cardImage,
    title: e.cardTitle,
    titleEn: e.cardTitleEn,
    titleEs: e.cardTitleEs,
  }));

  const faqs = homeFaqs({ destinations: destinations.length, regions: regions.length, tours: tours.length });
  const faqSchema = faqJsonLd(
    faqs.map((f) => ({
      question: pick(locale, f.question, f.questionEn, f.questionEs),
      answer: pick(locale, f.answer, f.answerEn, f.answerEs),
    }))
  );

  return (
    <main className="flex-1">
      {faqSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqSchema }} />}
      <Hero />
      <Mission />
      <Testimonials items={testimonials} />
      <TravelerTypes types={travelerTypeCards} />
      <FeaturedTours />
      <OurApproach />
      <TrustStrip />
      <section id="faq" className="scroll-mt-40 bg-white px-6 py-16 sm:py-20 lg:px-10">
        <FaqAccordion faqs={faqs} />
      </section>
      <ClosingCta />
    </main>
  );
}
