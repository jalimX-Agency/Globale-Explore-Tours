import { getNavData } from "@/lib/siteChrome";
import { Navigation } from "@/components/get/Navigation";

export async function NavigationServer() {
  const { destinations, experienceTypes } = await getNavData();
  return <Navigation destinations={destinations} experienceTypes={experienceTypes} />;
}
