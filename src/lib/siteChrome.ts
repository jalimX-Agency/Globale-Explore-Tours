import { unstable_cache } from "next/cache";
import { db } from "@/lib/db";
import { DESTINATION_WITH_TRIPS } from "@/lib/tripVisibility";

// Nav + footer sit in the locale layout, so they ran 4 queries on every page (re)generation —
// thousands of them after each admin save, keeping Neon awake. Cached across requests instead;
// every revalidatePath("/[locale]", "layout") in the admin is paired with revalidateTag(SITE_CHROME_TAG).
export const SITE_CHROME_TAG = "site-chrome";

export const getNavData = unstable_cache(
  async () => {
    const [destinations, experienceTypes] = await Promise.all([
      db.destination.findMany({
        where: DESTINATION_WITH_TRIPS,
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
  },
  ["site-nav"],
  { tags: [SITE_CHROME_TAG], revalidate: 604800 }
);

export const getFooterData = unstable_cache(
  async () => {
    const [destinations, experienceTypes] = await Promise.all([
      db.destination.findMany({
        where: DESTINATION_WITH_TRIPS,
        orderBy: [{ featured: "desc" }, { order: "asc" }],
        take: 10,
        select: { slug: true, name: true, nameEn: true, nameEs: true, regionSlug: true },
      }),
      db.experienceType.findMany({
        where: { parentId: null },
        orderBy: { order: "asc" },
        select: { slug: true, kind: true, cardTitle: true, cardTitleEn: true, cardTitleEs: true },
      }),
    ]);
    return { destinations, experienceTypes };
  },
  ["site-footer"],
  { tags: [SITE_CHROME_TAG], revalidate: 604800 }
);
