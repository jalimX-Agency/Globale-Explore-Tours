// What the agency sells: its own list (the CRM), and the trips of the website, only read here.
import type { Product, ProductType, ProductUnit } from "@/lib/crm-types";
import { money } from "@/lib/trip";

export const PRODUCT_TYPES: { value: ProductType; label: string }[] = [
  { value: "circuit", label: "Circuit" },
  { value: "excursion", label: "Excursion" },
  { value: "activite", label: "Activité" },
  { value: "hebergement", label: "Hébergement" },
  { value: "transport", label: "Transport" },
  { value: "assistance", label: "Assistance" },
];
export const typeLabel = (t: ProductType) => PRODUCT_TYPES.find((x) => x.value === t)?.label ?? t;

export const UNITS: { value: ProductUnit; label: string }[] = [
  { value: "personne", label: "par personne" },
  { value: "voyage", label: "par voyage" },
  { value: "nuit", label: "par nuit" },
];
export const unitLabel = (u: ProductUnit) => UNITS.find((x) => x.value === u)?.label ?? u;

export type SiteTrip = {
  id: string;
  name: string;
  destination: string;
  /** As the site writes it: "8 jours". */
  duration: string;
  days: number | null;
  /** The site's starting price per person; null when it is on request. */
  price_cents: number | null;
};

export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’']/g, " ").replace(/\s+/g, " ").trim();
/** Written another way, still the same name: the CRM compares them like this too. */
export const sameName = (a: string, b: string) => plain(a).replace(/[^a-z0-9]/g, "") === plain(b).replace(/[^a-z0-9]/g, "");

export const matches = (text: string, query: string) => { const t = plain(text); return plain(query).split(" ").every((w) => t.includes(w)); };

export const priceOf = (p: Pick<Product, "price_cents" | "unit">) => (p.price_cents === null ? "Prix à saisir" : `${money(p.price_cents)} ${unitLabel(p.unit)}`);
export const sitePrice = (t: SiteTrip) => (t.price_cents === null ? "Sur demande" : `dès ${money(t.price_cents)} par personne`);
