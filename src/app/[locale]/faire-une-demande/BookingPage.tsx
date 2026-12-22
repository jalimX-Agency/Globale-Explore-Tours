import { getChrome, getTours } from "@/lib/siteData";
import type { Locale } from "@/lib/i18n/locales";
import { BookingForm } from "./BookingForm";

function pick(locale: Locale, frText: string, enText: string, esText: string) {
  if (locale === "en") return enText || frText;
  if (locale === "es") return esText || frText;
  return frText;
}

/** The request form, about one trip when `tourSlug` names a visible one. */
export async function BookingPage({ locale, tourSlug }: { locale: Locale; tourSlug?: string }) {
  const { destinations } = await getChrome();
  const tour = tourSlug ? (await getTours()).find((t) => t.slug === tourSlug) : undefined;

  const preselectedTour = tour
    ? {
        id: tour.id,
        name: pick(locale, tour.name, tour.nameEn, tour.nameEs),
        price: tour.price,
        currency: tour.currency,
        duration: pick(locale, tour.duration, tour.durationEn, tour.durationEs),
        image: tour.image,
      }
    : null;

  const destinationOptions = destinations
    .map((d) => ({ slug: d.slug, label: pick(locale, d.name, d.nameEn, d.nameEs) }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));

  return <BookingForm preselectedTour={preselectedTour} destinationOptions={destinationOptions} locale={locale} />;
}
