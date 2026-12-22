import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getPost, getTours, toCard } from "@/lib/siteData";
import { isLocale, DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { LocaleLink } from "@/components/get/LocaleLink";
import { Breadcrumb } from "@/components/get/Breadcrumb";
import { ArrowLeft } from "lucide-react";
import { pageMetadata, breadcrumbJsonLd, articleJsonLd } from "@/lib/seo";
import { BLOG_DESTINATIONS } from "@/lib/blogDestinations";
import { TripsShowcase } from "@/components/get/TripsShowcase";

export const revalidate = 604800; // 7 days: edits revalidate on demand (see src/lib/revalidateSite.ts)

// Without generateStaticParams (even an empty one) Next renders a dynamic route on every
// request and ignores `revalidate`: each post view hit the database uncached, and a burst of
// crawler requests timed out into 500s. Returning [] builds no post at deploy time but caches
// each one on its first visit (ISR); publishing, editing or deleting a post revalidates it.
export async function generateStaticParams() {
  return [];
}

function pick(locale: Locale, frText: string, enText: string, esText: string) {
  if (locale === "en") return enText || frText;
  if (locale === "es") return esText || frText;
  return frText;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale, slug } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const post = await getPost(slug);
  if (!post) return { title: "Article" };
  return pageMetadata({
    locale,
    path: `/blog/${slug}`,
    title: pick(locale, post.title, post.titleEn, post.titleEs),
    description: pick(locale, post.excerpt, post.excerptEn, post.excerptEs) || undefined,
    image: post.image || undefined,
  });
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale: rawLocale, slug } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;

  const post = await getPost(slug);
  if (!post) notFound();

  const title = pick(locale, post.title, post.titleEn, post.titleEs);
  const content = pick(locale, post.content, post.contentEn, post.contentEs);
  const excerpt = pick(locale, post.excerpt, post.excerptEn, post.excerptEs);
  const journalLabel = locale === "en" ? "Travel Journal" : locale === "es" ? "Diario de viaje" : "Journal";
  const breadcrumb = [{ label: journalLabel, href: "/blog" }, { label: title }];
  const byLabel = locale === "en" ? "By" : locale === "es" ? "Por" : "Par";
  const updatedLabel = locale === "en" ? "Updated" : locale === "es" ? "Actualizado el" : "Mis à jour le";
  // A visible, machine-readable date is a freshness signal both Google and AI answer engines
  // weigh when picking which source to cite.
  const createdAt = new Date(post.createdAt);
  const updatedAt = new Date(post.updatedAt);
  const updatedOn = updatedAt.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });

  // Trips for the destination(s) this guide covers, so readers planning a trip land on circuits
  // they can enquire about (and the trip pages get links from the site's most-seen pages).
  const destinationSlugs = BLOG_DESTINATIONS[slug] ?? [];
  const relatedTours =
    destinationSlugs.length || post.category
      ? (await getTours())
          .filter((t) => destinationSlugs.includes(t.destination.slug) || (post.category && t.destination.name === post.category))
          .slice(0, 6)
          .map(toCard)
      : [];
  const relatedTripsHeading =
    locale === "en" ? "Our trips for this destination" : locale === "es" ? "Nuestros circuitos para este destino" : "Nos circuits pour cette destination";

  return (
    <>
      <main className="mx-auto max-w-3xl px-6 py-16 sm:py-24">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd(locale, breadcrumb, `/blog/${slug}`) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: articleJsonLd({
              headline: title,
              description: excerpt || undefined,
              image: post.image || undefined,
              url: `https://www.globaleexploretours.com/${locale}/blog/${slug}`,
              datePublished: createdAt,
              dateModified: updatedAt,
              author: post.author || undefined,
              locale,
            }),
          }}
        />
        <Breadcrumb items={breadcrumb} />

        <LocaleLink
          href="/blog"
          className="mt-6 inline-flex items-center gap-1.5 text-sm text-neutral-500 transition-colors hover:text-neutral-900"
        >
          <ArrowLeft className="size-3.5" />
          {journalLabel}
        </LocaleLink>

        <div className="mt-6 mb-8">
          {post.category && <p className="label-eyebrow text-neutral-400">{post.category}</p>}
          <h1 className="font-display mt-2 text-3xl sm:text-4xl">{title}</h1>
          <p className="mt-3 text-sm text-neutral-500">
            {post.author && (
              <>
                {byLabel} {post.author} ·{" "}
              </>
            )}
            {updatedLabel} <time dateTime={updatedAt.toISOString()}>{updatedOn}</time>
          </p>
        </div>

        {post.image && (
          <div className="relative mb-10 aspect-[16/9] w-full overflow-hidden rounded-sm bg-neutral-100">
            <Image src={post.image} alt={title} fill className="object-cover" priority />
          </div>
        )}

        {/* `content` is authored HTML entered by an admin (see /admin/blog), never raw
            visitor input, so there is no XSS risk from rendering it directly. */}
        <div
          className="blog-content prose prose-neutral max-w-none prose-headings:font-display prose-img:rounded-sm"
          dangerouslySetInnerHTML={{ __html: content }}
        />
      </main>
      {relatedTours.length > 0 && (
        <div className="mx-auto max-w-7xl px-6 pb-16 lg:px-10">
          <TripsShowcase
            heading={relatedTripsHeading}
            tours={relatedTours}
          />
        </div>
      )}
    </>
  );
}
