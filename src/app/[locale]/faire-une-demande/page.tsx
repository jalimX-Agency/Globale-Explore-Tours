import type { Metadata } from "next";
import { isLocale, DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { BookingPage } from "./BookingPage";
import { pageMetadata } from "@/lib/seo";

const META = {
  fr: { title: "Faire une demande", description: "Décrivez le voyage que vous imaginez et recevez une proposition sur-mesure de notre équipe, sous 24h." },
  en: { title: "Make a request", description: "Tell us about the trip you're imagining and receive a tailor-made proposal from our team within 24h." },
  es: { title: "Hacer una solicitud", description: "Cuéntenos el viaje que imagina y reciba una propuesta a medida de nuestro equipo de expertos locales en 24h." },
} as const satisfies Record<Locale, { title: string; description: string }>;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  return pageMetadata({ locale, path: "/faire-une-demande", ...META[locale] });
}

export const revalidate = 604800; // 7 days: edits revalidate on demand (see src/lib/revalidateSite.ts)

// `?tour=<slug>` links are rewritten to ./[tour] in next.config.ts. Reading searchParams here
// would render this page, linked from every page of the site, on each visit.
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <BookingPage locale={isLocale(locale) ? locale : DEFAULT_LOCALE} />;
}
