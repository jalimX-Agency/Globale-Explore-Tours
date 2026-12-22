import { getChrome } from "@/lib/siteData";
import { Navigation } from "@/components/get/Navigation";

export async function NavigationServer() {
  const { destinations, experienceTypes } = await getChrome();
  return <Navigation destinations={destinations} experienceTypes={experienceTypes} />;
}
