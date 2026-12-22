import { getFeaturedTourCards } from "@/lib/siteData";
import { FeaturedToursShowcase } from "./FeaturedToursShowcase";

export async function FeaturedTours() {
  const tours = await getFeaturedTourCards(10);
  if (tours.length === 0) return null;
  return <FeaturedToursShowcase tours={tours} />;
}
