import { cache } from "react";
import { Prisma } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { db } from "@/lib/db";
import { VISIBLE_TOUR } from "@/lib/tripVisibility";
import { blogSlugsForDestination } from "@/lib/blogDestinations";
import type { TourCardData } from "@/components/get/TourCard";

// Every database read of the public site goes through this file.
//
// Neon bills the time the database is awake, and one query keeps it awake for 5 minutes. Caching
// the pages alone was not enough: an admin save marks hundreds of pages stale, then crawlers
// rebuild them one by one over days, each rebuild waking the database again. Here the *data* is
// cached and shared, so rebuilding a page reads the cache and only the data that really changed
// is queried again, once.
//
// Rules:
// - Public pages never call `db` directly.
// - After a write, call the matching helper in revalidateSite.ts. Never use revalidatePath on a
//   public page: it also discards every cached read that page makes, which defeats the sharing.
// - Dates come back as ISO strings (cached values are JSON).

export const TAGS = {
  all: "site-data", // on every read
  tours: "tours",
  regionTours: (regionSlug: string) => `tours:${regionSlug}`,
  tour: (slug: string) => `tour:${slug}`,
  destinations: "destinations",
  destination: (id: string) => `destination:${id}`,
  regions: "regions",
  experiences: "experiences",
  testimonials: "testimonials",
  chrome: "site-chrome", // nav + footer: on every page, so expired only when a menu entry changes
  blog: "blog",
  post: (slug: string) => `post:${slug}`,
  guides: (destinationSlug: string) => `guides:${destinationSlug}`,
};

const WEEK = 604800;

// Set in next.config.ts, different for every build. The build cache restored by Vercel knows
// nothing of the edits made since the previous deploy, so without this a deploy could prerender
// pages with old content.
const VERSION = process.env.DATA_CACHE_VERSION ?? "dev";

type Json<T> = T extends Date ? string : T extends (infer U)[] ? Json<U>[] : T extends object ? { [K in keyof T]: Json<T[K]> } : T;

// Neon sleeps when idle and can take longer to wake than one connection attempt lasts. Without a
// second try, a single slow wake-up failed the whole deploy.
async function awake<T>(load: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await load();
    } catch (error) {
      if (attempt === 4 || !(error instanceof Prisma.PrismaClientInitializationError)) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

function cached<T>(key: string[], tags: string[], load: () => Promise<T>): Promise<Json<T>> {
  const read = async () => JSON.parse(JSON.stringify(await awake(load))) as Json<T>;
  // unstable_cache puts the function's source in the key, and its minified names differ from one
  // bundle to the next: without a fixed text each group of routes kept, and queried, its own copy.
  read.toString = () => "siteData";
  return unstable_cache(read, [VERSION, ...key], { tags: [TAGS.all, ...tags], revalidate: WEEK })();
}

// ---------------------------------------------------------------- trips

const TOUR_SELECT = {
  id: true, slug: true, destinationId: true,
  name: true, nameEn: true, nameEs: true, tagline: true, taglineEn: true, taglineEs: true,
  price: true, originalPrice: true, currency: true, duration: true, durationEn: true, durationEs: true,
  theme: true, image: true, format: true,
  // Filters and sorting only; toCard() leaves them out of what is sent to the browser.
  featured: true, order: true, feeling: true, bestMonths: true, travelerTypes: true, updatedAt: true,
  destination: { select: { slug: true, name: true, regionSlug: true } },
} as const;

const TOUR_ORDER = [{ featured: "desc" as const }, { order: "asc" as const }];

/** Every visible trip, featured first. */
export const getTours = cache(() =>
  cached(["tours"], [TAGS.tours], () => db.tour.findMany({ where: VISIBLE_TOUR, orderBy: TOUR_ORDER, select: TOUR_SELECT }))
);

/** Same, for one region: a trip edit then leaves the other regions' pages alone. */
export const getRegionTours = cache((regionSlug: string) =>
  cached(["region-tours", regionSlug], [TAGS.regionTours(regionSlug)], () =>
    db.tour.findMany({ where: { ...VISIBLE_TOUR, destination: { regionSlug } }, orderBy: TOUR_ORDER, select: TOUR_SELECT })
  )
);

export type SiteTour = Awaited<ReturnType<typeof getTours>>[number];

export function toCard(t: SiteTour): TourCardData & { destinationSlug: string; regionSlug: string } {
  return {
    slug: t.slug, name: t.name, nameEn: t.nameEn, nameEs: t.nameEs, tagline: t.tagline, taglineEn: t.taglineEn, taglineEs: t.taglineEs,
    price: t.price, originalPrice: t.originalPrice, currency: t.currency, duration: t.duration, durationEn: t.durationEn, durationEs: t.durationEs,
    theme: t.theme, image: t.image, format: t.format, destinationSlug: t.destination.slug, regionSlug: t.destination.regionSlug,
  };
}

/** The featured trips in their manual order (homepage, agency page). */
export async function getFeaturedTourCards(take: number) {
  return (await getTours()).filter((t) => t.featured).slice(0, take).map(toCard);
}

/** Trip descriptions, for llms.txt only: too long to sit in every trip list. */
export function getTourDescriptions() {
  return cached(["tour-descriptions"], [TAGS.tours], () => db.tour.findMany({ where: VISIBLE_TOUR, select: { id: true, description: true, descriptionEn: true } }));
}

/** Where hidden trips lived: their URL redirects to their destination. */
export const getHiddenTours = cache(() =>
  cached(["hidden-tours"], [TAGS.tours], () => db.tour.findMany({ where: { hidden: true }, select: { slug: true, destination: { select: { slug: true, regionSlug: true } } } }))
);

/** One trip with everything its page shows. Check the slug against a list first: any other slug costs a query. */
export const getTour = cache((slug: string) =>
  cached(["tour", slug], [TAGS.tour(slug)], () =>
    db.tour.findUnique({
      where: { slug },
      include: {
        chapters: { orderBy: { order: "asc" }, include: { days: { orderBy: { order: "asc" } } } },
        sections: { orderBy: { order: "asc" } },
        hotels: { orderBy: { order: "asc" } },
        // Standard-format trips' day-by-day stops — only used for the TouristTrip schema's route.
        itineraryDays: {
          where: { chapterId: null },
          orderBy: [{ dayNumber: "asc" }, { order: "asc" }],
          select: { location: true, locationEn: true, locationEs: true },
        },
      },
    })
  )
);

// ---------------------------------------------------------------- destinations and regions

/** Every destination, with `hasTrips` telling whether it is shown publicly. */
export const getDestinations = cache(() =>
  cached(["destinations"], [TAGS.destinations], async () => {
    const rows = await db.destination.findMany({
      orderBy: { order: "asc" },
      include: { _count: { select: { tours: { where: VISIBLE_TOUR } } } },
    });
    return rows.map(({ _count, ...d }) => ({ ...d, hasTrips: _count.tours > 0 }));
  })
);

export async function getVisibleDestinations() {
  return (await getDestinations()).filter((d) => d.hasTrips);
}

export async function getDestination(slug: string) {
  return (await getDestinations()).find((d) => d.slug === slug) ?? null;
}

export const getDestinationContent = cache((id: string) =>
  cached(["destination-content", id], [TAGS.destination(id)], async () => {
    const [blocks, faqs] = await Promise.all([
      db.contentBlock.findMany({ where: { destinationId: id }, orderBy: [{ section: "asc" }, { order: "asc" }] }),
      db.faq.findMany({ where: { destinationId: id }, orderBy: { order: "asc" } }),
    ]);
    return { blocks, faqs };
  })
);

export const getRegions = cache(() =>
  cached(["regions"], [TAGS.regions], () =>
    db.region.findMany({
      orderBy: { order: "asc" },
      include: { blocks: { orderBy: [{ section: "asc" }, { order: "asc" }] }, faqs: { orderBy: { order: "asc" } } },
    })
  )
);

// ---------------------------------------------------------------- experiences, testimonials, menus

export const getExperienceTypes = cache(() =>
  cached(["experiences"], [TAGS.experiences], () =>
    db.experienceType.findMany({
      orderBy: { order: "asc" },
      include: { contentBlocks: { orderBy: { order: "asc" } }, faqs: { orderBy: { order: "asc" } } },
    })
  )
);

export type TestimonialItem = { quote: string; author: string };

/** Reviews as shown on the site, passed to <Testimonials> so they are in the server HTML. */
export const getTestimonials = cache(() =>
  cached(["testimonials"], [TAGS.testimonials], async () => {
    const rows = await db.testimonial.findMany({ orderBy: { order: "asc" }, select: { quote: true, author: true, location: true } });
    return rows.map((t) => ({ quote: t.quote, author: t.location ? `${t.author}, ${t.location}` : t.author }));
  })
);

/** Nav and footer entries. Queried on its own so that pages don't depend on the big lists above. */
export const getChrome = cache(() =>
  cached(["chrome"], [TAGS.chrome], async () => {
    const [destinations, experienceTypes] = await Promise.all([
      db.destination.findMany({
        where: { tours: { some: VISIBLE_TOUR } },
        orderBy: [{ regionSlug: "asc" }, { order: "asc" }],
        select: { slug: true, name: true, nameEn: true, nameEs: true, region: true, regionEn: true, regionEs: true, regionSlug: true, heroImage: true, order: true, featured: true },
      }),
      db.experienceType.findMany({
        where: { parentId: null }, // sub-pages surface only via their parent's own page
        orderBy: { order: "asc" },
        select: { slug: true, kind: true, cardImage: true, cardTitle: true, cardTitleEn: true, cardTitleEs: true, cardDescription: true, cardDescriptionEn: true, cardDescriptionEs: true },
      }),
    ]);
    return { destinations, experienceTypes };
  })
);

// ---------------------------------------------------------------- blog

/** Every post without its content: journal listing, sitemap, llms.txt. */
export const getPosts = cache(() =>
  cached(["posts"], [TAGS.blog], () =>
    db.blogPost.findMany({
      orderBy: [{ featured: "desc" }, { createdAt: "desc" }],
      select: { id: true, slug: true, title: true, titleEn: true, titleEs: true, excerpt: true, excerptEn: true, excerptEs: true, image: true, category: true, order: true, featured: true, updatedAt: true },
    })
  )
);

/** One post, or null. The list is checked first, so made-up URLs (bots) don't each cost a query. */
export const getPost = cache(async (slug: string) =>
  (await getPosts()).some((p) => p.slug === slug) ? cached(["post", slug], [TAGS.post(slug)], () => db.blogPost.findUnique({ where: { slug } })) : null
);

/** The guides about a destination, newest first. Own tag: the daily post refreshes only its destination. */
export const getGuides = cache((destinationSlug: string, destinationName: string) => {
  const slugs = blogSlugsForDestination(destinationSlug);
  return cached(["guides", destinationSlug, destinationName, ...slugs], [TAGS.guides(destinationSlug)], () =>
    db.blogPost.findMany({
      where: { OR: [{ slug: { in: slugs } }, { category: destinationName }] },
      orderBy: { createdAt: "desc" },
      take: 9,
      select: { slug: true, title: true, titleEn: true, titleEs: true, excerpt: true, excerptEn: true, excerptEs: true, image: true },
    })
  );
});
