import { getChrome } from "@/lib/siteData";
import { Footer } from "@/components/get/Footer";

export async function FooterServer() {
  const { destinations, experienceTypes } = await getChrome();
  // Featured destinations first, then the manual order; only these fields reach the browser.
  const top = [...destinations]
    .sort((a, b) => Number(b.featured) - Number(a.featured) || a.order - b.order)
    .slice(0, 10)
    .map(({ slug, name, nameEn, nameEs, regionSlug }) => ({ slug, name, nameEn, nameEs, regionSlug }));
  const experiences = experienceTypes.map(({ slug, kind, cardTitle, cardTitleEn, cardTitleEs }) => ({ slug, kind, cardTitle, cardTitleEn, cardTitleEs }));
  return <Footer destinations={top} experienceTypes={experiences} />;
}
