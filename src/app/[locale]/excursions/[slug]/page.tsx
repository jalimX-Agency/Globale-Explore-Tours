import { notFound, redirect } from "next/navigation";
import { getHiddenTours, getTours } from "@/lib/siteData";
import { isLocale, DEFAULT_LOCALE } from "@/lib/i18n/locales";

// Legacy flat URL — every trip now lives at its canonical nested destination URL
// (/destinations/[region]/[country]/[slug]). This route only exists so old links
// (bookmarks, external references, the sitemap before it was updated) keep working.
export const revalidate = 604800; // 7 days: edits revalidate on demand (see src/lib/revalidateSite.ts)

// Empty on purpose: without it Next runs this route on every request and ignores `revalidate`.
export async function generateStaticParams() {
  return [];
}

export default async function LegacyExcursionRedirect({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale: rawLocale, slug } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;

  const tour = [...(await getTours()), ...(await getHiddenTours())].find((t) => t.slug === slug);
  if (!tour) notFound();

  redirect(`/${locale}/destinations/${tour.destination.regionSlug}/${tour.destination.slug}/${tour.slug}`);
}
