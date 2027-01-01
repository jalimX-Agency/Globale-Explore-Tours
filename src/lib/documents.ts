// What the documents of a trip are, and what can be guessed from the name of a file.
import type { DocumentType, TripDetail, TripDocument, TripTraveler } from "@/lib/crm-types";
import { travelerName } from "@/lib/trip";

export type DocumentGroup = "client" | "passport" | "internal";

export const DOCUMENT_TYPES: Record<DocumentType, { label: string; group: DocumentGroup }> = {
  billet: { label: "Billet", group: "client" },
  voucher: { label: "Voucher", group: "client" },
  assurance: { label: "Assurance", group: "client" },
  programme: { label: "Programme", group: "client" },
  passeport: { label: "Passeport", group: "passport" },
  contrat: { label: "Contrat signé", group: "internal" },
  preuve: { label: "Preuve de paiement", group: "internal" },
  facture: { label: "Facture fournisseur", group: "internal" },
  autre: { label: "Autre, interne", group: "internal" },
};

/** What can arrive before the trip is sold, and wait on the client's record. */
export const RECORD_TYPES: { value: DocumentType; label: string }[] = [
  { value: "passeport", label: "Passeport ou pièce d'identité" },
  { value: "programme", label: "Programme" },
  { value: "contrat", label: "Contrat" },
  { value: "preuve", label: "Preuve de paiement" },
  { value: "autre", label: "Autre" },
];

export const groupOf = (d: { type: DocumentType }) => DOCUMENT_TYPES[d.type].group;

export const MAX_BYTES = 15 * 1024 * 1024;
/** Base64 adds a third, and many mailboxes refuse an email above 25 MB. */
export const MAX_EMAIL_BYTES = 18 * 1024 * 1024;

export const sizeText = (bytes: number) =>
  bytes < 100_000 ? `${Math.max(1, Math.round(bytes / 1000))}\u00a0Ko` : `${(bytes / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}\u00a0Mo`;

export const travelerLabel = (trip: Pick<TripDetail, "travelers">, id: number) => {
  const i = trip.travelers.findIndex((t) => t.id === id);
  return i < 0 ? "" : travelerName(trip.travelers[i]) || `Voyageur ${i + 1}`;
};
export const firstNameOf = (trip: Pick<TripDetail, "travelers">, id: number) =>
  trip.travelers.find((t) => t.id === id)?.first_name || travelerLabel(trip, id);

export const fileName = (d: Pick<TripDocument, "name" | "ext">) => `${d.name.replace(/[\\/:*?"<>|]+/g, " ").trim()}.${d.ext}`;

export const tripPath = (id: number) => `/admin/crm/dossiers/${id}`;
export const clientPath = (id: number) => `/admin/crm/prospects/${id}`;
export const fileHref = (tripId: number, d: { id: number }) => `${tripPath(tripId)}/documents/${d.id}`;

/** The day the CRM erases the copies: six months after the return. */
export function passportsGoneOn(trip: Pick<TripDetail, "return_on">): string | null {
  if (!trip.return_on) return null;
  const [y, m, d] = trip.return_on.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + 6, 0)).getUTCDate();
  return new Date(Date.UTC(y, m + 5, Math.min(d, last) + 1)).toISOString().slice(0, 10);
}

/** The copy is here, but its number or its date has not been typed in yet. */
export const toCopy = (t: TripTraveler) => t.passport_hint === null || t.passport_expires_on === null;

/** Nothing about this passport has arrived, neither the copy nor its date. */
export const passportMissing = (t: TripTraveler, documents: TripDocument[]) =>
  t.passport_expires_on === null && !documents.some((d) => d.type === "passeport" && d.traveler_id === t.id);

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const words = (s: string) => plain(s).split(/[^a-z0-9]+/).filter(Boolean);

// What stays inside the agency comes first: "facture lodge.pdf" must never be taken for a voucher.
const HINTS: [RegExp, DocumentType][] = [
  [/facture|invoice/, "facture"],
  [/contrat|contract/, "contrat"],
  [/preuve|virement|recu\b|receipt/, "preuve"],
  [/passe?port/, "passeport"],
  [/voucher|hotel|lodge|riad|transfer|bon d.?echange/, "voucher"],
  [/billet|ticket|boarding|embarquement|\bvols?\b|flight/, "billet"],
  [/assurance|insurance/, "assurance"],
  [/programme|program|itinerai|itinerar/, "programme"],
];

export function guess(filename: string, travelers: TripTraveler[], types: DocumentType[]): { type: DocumentType | ""; traveler: number | null } {
  const text = words(filename).join(" ");
  const seen = HINTS.find(([hint]) => hint.test(text))?.[1];
  const type = seen && types.includes(seen) ? seen : "";
  const named = travelers.filter((t) => t.first_name && words(t.first_name).every((w) => words(filename).includes(w)));
  return { type, traveler: named.length === 1 ? named[0].id : null };
}

// Words that only say which device or app made the file.
const NOISE = /^\d+$|^(img|image|dsc|dcim|photo|pxl|scan|scanned|whatsapp|wa\d*|screenshot|capture|ecran|copie|document|doc|file|fichier|pdf|at|am|pm|sans|titre|untitled|telechargement|download)$|^[a-f0-9]{8,}$/;

/** "voucher-lodge-amboseli.pdf" says something; "IMG_2044.jpg" and "WhatsApp Image 2026-12-26" do not. */
export function documentName(filename: string, type: DocumentType, person: string | null): string {
  if (type === "passeport") return `Passeport${person ? ` de ${person}` : ""}`;
  const base = filename.replace(/\.\w{2,5}$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  const told = words(base).filter((w) => !NOISE.test(w));
  return told.length ? (base[0].toUpperCase() + base.slice(1)).slice(0, 150) : DOCUMENT_TYPES[type].label;
}

/** Who a passport on the record belongs to, as far as its name says: "passeport-marc.jpg" is Marc's, "IMG_2041.jpg" is taken for the client's. */
export function recordName(filename: string, type: DocumentType, client: string): string {
  if (type !== "passeport") return documentName(filename, type, null);
  const told = filename.replace(/\.\w{2,5}$/, "").split(/[^\p{L}]+/u).filter((w) => w.length > 1 && !NOISE.test(plain(w)) && !/^(passe?ports?|pass|cni|carte|piece|identite|identity|id|nationale|recto|verso|de|du|la)$/.test(plain(w)));
  return `Passeport de ${told.length ? told.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(" ") : client}`.slice(0, 150);
}

/** The one traveler a passport's name points to. */
export function holderOf(name: string, travelers: { id: number; first_name: string | null }[]): number | null {
  const said = words(name);
  const named = travelers.filter((t) => t.first_name && words(t.first_name).every((w) => said.includes(w)));
  return named.length === 1 ? named[0].id : travelers.length === 1 ? travelers[0].id : null;
}
