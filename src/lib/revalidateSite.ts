import { revalidateTag } from "next/cache";
import { db } from "@/lib/db";
import { BLOG_DESTINATIONS } from "@/lib/blogDestinations";
import { TAGS } from "@/lib/siteData";

// What to refresh after a write. Public pages and the data they read are cached for 7 days (see
// siteData.ts); expiring a tag refreshes that data and every page that used it. Keep these as
// narrow as the change: each expired tag is a query that wakes Neon.

function expire(...tags: string[]) {
  for (const tag of new Set(tags)) revalidateTag(tag, { expire: 0 });
}

/** Everything. For changes made outside the admin (scripts, direct database edits). */
export function revalidateAll() {
  expire(TAGS.all);
}

/**
 * After a trip is saved. `slugs`: its slug before and after. `listed`: true when the trip appeared
 * in or left the public site (created, deleted, hidden or shown), which can add or remove its
 * destination from the menus and lists.
 */
export function revalidateTour({ slugs, regionSlug, listed }: { slugs: string[]; regionSlug: string; listed: boolean }) {
  expire(TAGS.tours, TAGS.regionTours(regionSlug), ...slugs.map(TAGS.tour));
  if (listed) expire(TAGS.destinations, TAGS.chrome);
}

/** After a destination is saved. `before`: its slug and region prior to the save. */
export function revalidateDestination(id: string, versions: { slug: string; regionSlug: string }[]) {
  expire(
    TAGS.destinations, TAGS.destination(id), TAGS.chrome,
    TAGS.tours, // trip cards carry their destination's slug and region (their link)
    ...versions.flatMap((v) => [TAGS.regionTours(v.regionSlug), TAGS.guides(v.slug)])
  );
}

export function revalidateRegions() {
  expire(TAGS.regions);
}

export function revalidateExperiences() {
  expire(TAGS.experiences, TAGS.chrome);
}

/** A trip was added to or removed from an experience page. */
export function revalidateTourLists(slug: string) {
  expire(TAGS.tours, TAGS.tour(slug));
}

export function revalidateTestimonials() {
  expire(TAGS.testimonials);
}

/** After a post is published, edited or deleted. Pass its versions before and after the change. */
export async function revalidateBlogPosts(...versions: { slug: string; category: string }[]) {
  const destinations = await db.destination.findMany({
    where: {
      OR: [
        { slug: { in: versions.flatMap((v) => BLOG_DESTINATIONS[v.slug] ?? []) } },
        { name: { in: versions.map((v) => v.category).filter(Boolean) } },
      ],
    },
    select: { slug: true },
  });
  expire(TAGS.blog, ...versions.map((v) => TAGS.post(v.slug)), ...destinations.map((d) => TAGS.guides(d.slug)));
}
