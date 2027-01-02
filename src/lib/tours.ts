// Which page has a guided visit, and when it opens by itself. The words are in components/admin/help/steps.ts,
// loaded only when a visit opens.

export type TourState = { name: string; auto: boolean; /** Visit → version this person has seen. */ seen: Record<string, number> };

/** `version` goes up when a page gains a step: those who know the page are shown that step only. */
export type Tour = { key: string; version: number; /** Opens by itself the first time. */ auto?: "always" | "inside"; /** Only when coming from this page. */ from?: string };

const TOURS: [RegExp, Tour][] = [
  [/^\/admin\/crm$/, { key: "apercu", version: 1, auto: "always" }],
  [/^\/admin\/crm\/demandes$/, { key: "demandes", version: 1, auto: "inside" }],
  [/^\/admin\/crm\/prospects$/, { key: "prospects", version: 1, auto: "inside" }],
  [/^\/admin\/crm\/prospects\/\d+$/, { key: "fiche", version: 1, auto: "inside", from: "/admin/crm/prospects" }],
  [/^\/admin\/crm\/devis$/, { key: "devis", version: 1, auto: "inside" }],
  [/^\/admin\/crm\/dossiers$/, { key: "dossiers", version: 1, auto: "inside" }],
  [/^\/admin\/crm\/apporteurs$/, { key: "apporteurs", version: 1, auto: "inside" }],
  [/^\/admin\/crm\/rapports$/, { key: "rapports", version: 1, auto: "inside" }],
  [/^\/admin\/crm\/devis\/\d+$/, { key: "devis-detail", version: 1 }],
  [/^\/admin\/crm\/dossiers\/\d+$/, { key: "dossier", version: 1 }],
  [/^\/admin\/crm\/apporteurs\/\d+$/, { key: "apporteur", version: 1 }],
  [/^\/admin\/crm\/pipeline$/, { key: "pipeline", version: 1 }],
  [/^\/admin\/crm\/produits$/, { key: "produits", version: 1 }],
  [/^\/admin\/crm\/agences$/, { key: "agences", version: 1 }],
  [/^\/admin\/crm\/agences\/\d+$/, { key: "agence", version: 1 }],
  [/^\/admin\/crm\/commissions$/, { key: "commissions", version: 1 }],
  [/^\/admin\/crm\/messages$/, { key: "messages", version: 1 }],
  [/^\/admin\/crm\/abonnes$/, { key: "abonnes", version: 1 }],
  [/^\/admin\/crm\/importer$/, { key: "importer", version: 1 }],
  [/^\/admin\/crm\/modeles/, { key: "modeles", version: 1 }],
  [/^\/admin\/reglages$/, { key: "reglages", version: 1 }],
  [/^\/admin\/reglages\/banque$/, { key: "banque", version: 1 }],
  [/^\/admin\/reglages\/equipe$/, { key: "equipe", version: 1 }],
  [/^\/admin\/reglages\/donnees-personnelles$/, { key: "donnees", version: 1 }],
  [/^\/admin\/reglages\/donnees-personnelles\/registre$/, { key: "registre", version: 1 }],
  [/^\/admin\/reglages\/journal$/, { key: "journal", version: 1 }],
  [/^\/admin\/reglages\/sauvegardes$/, { key: "sauvegardes", version: 1 }],
  [/^\/admin\/profil$/, { key: "profil", version: 1 }],
  [/^\/admin\/regions$/, { key: "regions", version: 1 }],
  [/^\/admin\/destinations$/, { key: "destinations", version: 1 }],
  [/^\/admin\/tours$/, { key: "voyages", version: 1 }],
  [/^\/admin\/experiences$/, { key: "experiences", version: 1 }],
  [/^\/admin\/blog$/, { key: "blog", version: 1 }],
  [/^\/admin\/blog\/planning$/, { key: "planning", version: 1 }],
  [/^\/admin\/testimonials$/, { key: "temoignages", version: 1 }],
  [/^\/admin\/(regions|destinations|tours|experiences|blog)\/[^/]+$/, { key: "editeur", version: 1 }],
];

export const tourOf = (pathname: string): Tour | null => TOURS.find(([path]) => path.test(pathname))?.[1] ?? null;

/** A page reached by a link in an email, or reloaded, belongs to someone in a hurry: only the home page starts its visit then. */
export function opensAlone(tour: Tour, from: string | null): boolean {
  if (tour.auto === "always") return true;
  return tour.auto === "inside" && from !== null && (!tour.from || tour.from === from);
}
