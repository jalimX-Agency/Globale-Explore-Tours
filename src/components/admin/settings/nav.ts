import { Compass, Globe2, MapPin, Newspaper, Quote, Route } from "lucide-react";

/** The public website's own pages: listed in the settings and in their menu. */
export const SITE_NAV_ITEMS = [
  { href: "/admin/regions", label: "Régions", icon: Globe2, exact: false },
  { href: "/admin/destinations", label: "Destinations", icon: MapPin, exact: false },
  { href: "/admin/tours", label: "Voyages", icon: Route, exact: false },
  { href: "/admin/experiences", label: "Expériences", icon: Compass, exact: false },
  { href: "/admin/blog", label: "Blog", icon: Newspaper, exact: false },
  { href: "/admin/testimonials", label: "Témoignages", icon: Quote, exact: false },
];
