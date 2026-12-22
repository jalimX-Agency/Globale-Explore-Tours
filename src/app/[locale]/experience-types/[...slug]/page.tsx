import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getExperienceTypes, getTestimonials, getTours, toCard, type SiteTour } from "@/lib/siteData";
import { isLocale, DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { fr } from "@/lib/i18n/translations/fr";
import { en } from "@/lib/i18n/translations/en";
import { es } from "@/lib/i18n/translations/es";
import { getTravelerTypePage, type TravelerTypePage, type Localized, type LinkCardGroup } from "@/lib/experienceTypesData";
import { TravelerTypePageClient } from "./TravelerTypePageClient";
import { WhatTypePageClient, type WhatTypeContent } from "./WhatTypePageClient";
import { pageMetadata, breadcrumbJsonLd, faqJsonLd, composeDescription } from "@/lib/seo";

const NAV_EXPERIENCES = { fr: fr.nav.experiences, en: en.nav.experiences, es: es.nav.experiences };

const SUB_PAGE_GROUP_HEADINGS = {
  when: { fr: "Quand partir ?", en: "When to travel?", es: "¿Cuándo viajar?" },
  type: { fr: "Quel type de séjour ?", en: "What type of trip?", es: "¿Qué tipo de viaje?" },
  persona: { fr: "Qui voyage ?", en: "Who's travelling?", es: "¿Quién viaja?" },
} satisfies Record<string, Localized>;

function pick(locale: Locale, l: Localized) {
  if (locale === "en") return l.en || l.fr;
  if (locale === "es") return l.es || l.fr;
  return l.fr;
}

type ExperienceTypeRow = NonNullable<Awaited<ReturnType<typeof getExperienceTypeRow>>>;
type ChildRow = ExperienceTypeRow["children"][number];

// Groups a page's DB children into up to 3 card grids by which filter dimension they use —
// matches Black Tomato's real family-holidays/luxury-honeymoons pages, each of which shows
// several such grids ("Who is travelling?" / "When are you travelling?" / "What type of
// trip?") rather than one flat list. A child with none of its own filters set (an "age" or
// "persona" sub-page — toddlers, teens... — nothing in Tour distinguishes those) falls into
// the last bucket.
function buildSubPageGroups(children: ChildRow[]): LinkCardGroup[] {
  if (children.length === 0) return [];
  const buckets: Record<keyof typeof SUB_PAGE_GROUP_HEADINGS, ChildRow[]> = { when: [], type: [], persona: [] };
  for (const child of children) {
    if (child.filterMonths) buckets.when.push(child);
    else if (child.filterTheme) buckets.type.push(child);
    else buckets.persona.push(child);
  }
  return (Object.keys(buckets) as (keyof typeof buckets)[])
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({
      heading: SUB_PAGE_GROUP_HEADINGS[key],
      cards: buckets[key].map((child) => ({
        key: child.id,
        image: child.cardImage || child.heroImage,
        title: { fr: child.cardTitle || child.heroTitle, en: child.cardTitleEn || child.heroTitleEn, es: child.cardTitleEs || child.heroTitleEs },
        desc: { fr: child.cardDescription, en: child.cardDescriptionEn, es: child.cardDescriptionEs },
        href: `/experience-types/${child.slug}`,
      })),
    }));
}

// Hero/overview/best-destinations/reassurance/FAQ content is admin-editable (ExperienceType +
// ContentBlock + Faq rows) — this adapts the DB row back into the TravelerTypePage shape
// TravelerTypePageClient already expects, so that component stays untouched. categorySections
// stays sourced from src/lib/experienceTypesData.ts for now (page-structure config, not
// day-to-day editorial content) — linkCardGroups, though, is fully DB-driven once a page has
// real sub-pages, overriding whatever static groups experienceTypesData.ts still has for it.
async function getTravelerTypeContent(row: ExperienceTypeRow): Promise<TravelerTypePage> {
  const staticExtras = getTravelerTypePage(row.slug);
  const subPageGroups = buildSubPageGroups(row.children);
  return {
    slug: row.slug,
    travelerTypeKey: row.travelerTypeKey as TravelerTypePage["travelerTypeKey"],
    heroImage: row.heroImage,
    heroTitle: { fr: row.heroTitle, en: row.heroTitleEn, es: row.heroTitleEs },
    heroSubtitle: { fr: row.heroSubtitle, en: row.heroSubtitleEn, es: row.heroSubtitleEs },
    overviewTitle: { fr: row.overviewTitle, en: row.overviewTitleEn, es: row.overviewTitleEs },
    overviewBody: { fr: row.overviewBody, en: row.overviewBodyEn, es: row.overviewBodyEs },
    categorySections: staticExtras?.categorySections,
    linkCardGroups: subPageGroups.length > 0 ? subPageGroups : staticExtras?.linkCardGroups,
    bestDestinations: row.contentBlocks
      .filter((b) => b.section === "bestDestinations")
      .map((b) => ({
        key: b.id,
        image: b.image,
        name: { fr: b.title, en: b.titleEn, es: b.titleEs },
        blurb: { fr: b.description, en: b.descriptionEn, es: b.descriptionEs },
        href: b.ctaHref,
      })),
    reassurance: row.contentBlocks
      .filter((b) => b.section === "reassurance")
      .map((b) => ({
        title: { fr: b.title, en: b.titleEn, es: b.titleEs },
        body: { fr: b.description, en: b.descriptionEn, es: b.descriptionEs },
      })),
    faqs: row.faqs.map((f) => ({
      question: { fr: f.question, en: f.questionEn, es: f.questionEs },
      answer: { fr: f.answer, en: f.answerEn, es: f.answerEs },
    })),
  };
}

function toWhatTypeContent(row: ExperienceTypeRow): WhatTypeContent {
  return {
    slug: row.slug,
    heroImage: row.heroImage,
    heroTitle: { fr: row.heroTitle, en: row.heroTitleEn, es: row.heroTitleEs },
    overviewBody: { fr: row.overviewBody, en: row.overviewBodyEn, es: row.overviewBodyEs },
    subPageGroups: buildSubPageGroups(row.children),
  };
}

async function getExperienceTypeRow(slug: string) {
  const rows = await getExperienceTypes();
  const row = rows.find((r) => r.slug === slug);
  if (!row) return null;
  return {
    ...row,
    parent: rows.find((r) => r.id === row.parentId) ?? null,
    children: rows.filter((r) => r.parentId === row.id),
  };
}

// A tour "belongs" to a page if it matches every filter field the page actually has set
// (AND across dimensions) — a sub-page with none of its own set simply falls back to
// whichever ones its parent has, so e.g. "toddlers" (no filters of its own) shows the same
// trips as "family-holidays" until someone tightens it from the admin.
// The safari page can't be expressed as one destination filter any more (the admin field holds a
// single destination, Kenya) now that every safari country has its own supplier circuits.
const SAFARI_DESTINATION_SLUGS = [
  "kenya", "tanzanie", "afrique-du-sud", "namibie", "botswana", "rwanda", "zambie",
  "ouganda", "zimbabwe", "mozambique", "malawi", "madagascar", "ethiopie",
];

function tourFilterForRow(row: ExperienceTypeRow): ((t: SiteTour) => boolean) | null {
  const travelerTypeKey = row.travelerTypeKey || row.parent?.travelerTypeKey;
  const filterTheme = row.filterTheme || row.parent?.filterTheme;
  const filterMonths = row.filterMonths || row.parent?.filterMonths;
  const filterDestinationId = row.filterDestinationId || row.parent?.filterDestinationId;

  const tests: ((t: SiteTour) => boolean)[] = [];
  if (travelerTypeKey) tests.push((t) => t.travelerTypes.includes(travelerTypeKey));
  if (filterTheme) tests.push((t) => t.theme === filterTheme);
  if (row.slug === "safari-holidays") tests.push((t) => SAFARI_DESTINATION_SLUGS.includes(t.destination.slug));
  else if (filterDestinationId) tests.push((t) => t.destinationId === filterDestinationId);
  if (filterMonths) {
    const months = filterMonths.split(",").map((m) => m.trim()).filter(Boolean);
    tests.push((t) => months.some((m) => t.bestMonths.includes(m)));
  }
  return tests.length > 0 ? (t) => tests.every((test) => test(t)) : null; // null: the page has no filter at all
}

export const revalidate = 604800; // 7 days: edits revalidate on demand (see src/lib/revalidateSite.ts)

export async function generateStaticParams() {
  const rows = await getExperienceTypes();
  return rows.map((r) => ({ slug: r.slug.split("/") }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string[] }>;
}): Promise<Metadata> {
  const { locale: rawLocale, slug } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;

  const row = await getExperienceTypeRow(slug.join("/"));
  if (!row) return { title: "Experience" };

  return pageMetadata({
    locale,
    path: `/experience-types/${slug.join("/")}`,
    title: pick(locale, { fr: row.heroTitle, en: row.heroTitleEn, es: row.heroTitleEs }),
    description: composeDescription(
      pick(locale, { fr: row.heroSubtitle, en: row.heroSubtitleEn, es: row.heroSubtitleEs }),
      pick(locale, { fr: row.overviewBody, en: row.overviewBodyEn, es: row.overviewBodyEs })
    ),
    image: row.heroImage || undefined,
  });
}

export default async function ExperienceTypePage({
  params,
}: {
  params: Promise<{ locale: string; slug: string[] }>;
}) {
  const { locale: rawLocale, slug } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;

  const row = await getExperienceTypeRow(slug.join("/"));
  if (!row) notFound();

  const experiencesLabel = pick(locale, NAV_EXPERIENCES);
  const breadcrumb = [{ label: experiencesLabel, href: "/experience-types" }];
  if (row.parent) {
    breadcrumb.push({
      label: pick(locale, { fr: row.parent.heroTitle, en: row.parent.heroTitleEn, es: row.parent.heroTitleEs }),
      href: `/experience-types/${row.parent.slug}`,
    });
  }

  const testimonials = await getTestimonials();

  const faqSchema = faqJsonLd(
    row.faqs.map((f) => ({
      question: pick(locale, { fr: f.question, en: f.questionEn, es: f.questionEs }),
      answer: pick(locale, { fr: f.answer, en: f.answerEn, es: f.answerEs }),
    }))
  );

  if (row.kind === "who") {
    const travelerContent = await getTravelerTypeContent(row);
    const filter = tourFilterForRow(row);
    const matching = (await getTours()).filter((t) => !filter || filter(t));
    const toursWithHref = matching.slice(0, 8).map(toCard);

    const categoryTours = travelerContent.categorySections?.length
      ? Object.fromEntries(
          travelerContent.categorySections.map((section) => [
            section.key,
            matching.filter((t) => !section.themeParam || t.theme === section.themeParam).slice(0, 6).map(toCard),
          ])
        )
      : undefined;

    const pageTitle = pick(locale, travelerContent.heroTitle);
    const fullBreadcrumb = [...breadcrumb, { label: pageTitle }];

    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd(locale, fullBreadcrumb, `/experience-types/${slug.join("/")}`) }}
        />
        {faqSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqSchema }} />}
        <TravelerTypePageClient
          content={travelerContent}
          tours={toursWithHref}
          categoryTours={categoryTours}
          breadcrumb={fullBreadcrumb}
          testimonials={testimonials}
        />
      </>
    );
  }

  // kind === "what" | "private"
  const content = toWhatTypeContent(row);
  const filter = tourFilterForRow(row);
  const toursWithHref = filter ? (await getTours()).filter(filter).slice(0, 8).map(toCard) : [];

  const siblingRows = (await getExperienceTypes()).filter((r) => r.kind === row.kind && r.parentId === row.parentId);
  const idx = siblingRows.findIndex((p) => p.slug === row.slug);
  const related: WhatTypeContent[] =
    idx === -1 || siblingRows.length <= 1
      ? []
      : [1, 2, 3].map((offset) => {
          const r = siblingRows[(idx + offset) % siblingRows.length];
          return {
            slug: r.slug,
            heroImage: r.heroImage,
            heroTitle: { fr: r.heroTitle, en: r.heroTitleEn, es: r.heroTitleEs },
            overviewBody: { fr: r.overviewBody, en: r.overviewBodyEn, es: r.overviewBodyEs },
          };
        });

  const pageTitle = pick(locale, content.heroTitle);
  const fullBreadcrumb = [...breadcrumb, { label: pageTitle }];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd(locale, fullBreadcrumb, `/experience-types/${slug.join("/")}`) }}
      />
      {faqSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqSchema }} />}
      <WhatTypePageClient
        content={content}
        tours={toursWithHref}
        related={related}
        breadcrumb={fullBreadcrumb}
        testimonials={testimonials}
        faqs={row.faqs}
      />
    </>
  );
}
