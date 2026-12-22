import { isLocale, DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { BookingPage } from "../BookingPage";

// Serves /faire-une-demande?tour=<slug> (rewrite in next.config.ts), so each trip's form is cached.
export { generateMetadata } from "../page";

export const revalidate = 604800;

// Empty on purpose: without it Next runs this route on every request and ignores `revalidate`.
export async function generateStaticParams() {
  return [];
}

export default async function Page({ params }: { params: Promise<{ locale: string; tour: string }> }) {
  const { locale, tour } = await params;
  return <BookingPage locale={isLocale(locale) ? locale : DEFAULT_LOCALE} tourSlug={tour} />;
}
