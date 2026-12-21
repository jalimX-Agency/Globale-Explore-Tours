import { getFooterData } from "@/lib/siteChrome";
import { Footer } from "@/components/get/Footer";

export async function FooterServer() {
  const { destinations, experienceTypes } = await getFooterData();
  return <Footer destinations={destinations} experienceTypes={experienceTypes} />;
}
