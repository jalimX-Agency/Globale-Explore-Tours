// The search opened from anywhere in the admin. Shared by its route and its window.

export type SearchRow = {
  id: number;
  title: string;
  detail: string;
  side: string | null;
  archived: boolean;
  /** Found through someone travelling with the client. */
  traveler: string | null;
};
export type SearchGroup = "contacts" | "trips" | "quotes" | "partners";
export type SearchResults = Record<SearchGroup, { total: number; rows: SearchRow[] }> & { contacts: { /** Shown by the list of clients, which leaves archived ones out. */ listed: number } };
export type SeenRow = SearchRow & { group: SearchGroup };
export type SearchPage = { href: string; label: string; words: string };

export const GROUPS: { key: SearchGroup; title: string; path: string; letter: string }[] = [
  { key: "contacts", title: "Clients", path: "/admin/crm/prospects", letter: "c" },
  { key: "trips", title: "Dossiers de voyage", path: "/admin/crm/dossiers", letter: "d" },
  { key: "quotes", title: "Devis", path: "/admin/crm/devis", letter: "q" },
  { key: "partners", title: "Agences partenaires", path: "/admin/crm/agences", letter: "a" },
];

export const recordHref = (group: SearchGroup, id: number) => `${GROUPS.find((g) => g.key === group)!.path}/${id}`;

/** Without accents or capitals, one character for one, so that a place in it is the same place in the text. */
export const fold = (text: string) => Array.from(text, (c) => c.normalize("NFD")[0].toLowerCase()).join("");

export const looksLikePhone = (text: string) => /^[\d\s+().\/-]+$/.test(text) && text.replace(/\D/g, "").length >= 6;

// ---- The last records opened: numbers only, the CRM gives the names back to whoever may still see them. ----

const SEEN = "admin-seen";
const KEPT = 6;

export function readSeen(who: string): string[] {
  try {
    const kept = JSON.parse(localStorage.getItem(SEEN) ?? "null") as { who: string; keys: string[] } | null;
    return kept?.who === who && Array.isArray(kept.keys) ? kept.keys : [];
  } catch {
    return [];
  }
}

export function noteSeen(who: string, pathname: string) {
  const [, path, id] = /^(\/admin\/crm\/[a-z]+)\/(\d+)$/.exec(pathname) ?? [];
  const group = GROUPS.find((g) => g.path === path);
  if (!group) return;
  const key = group.letter + id;
  try {
    localStorage.setItem(SEEN, JSON.stringify({ who, keys: [key, ...readSeen(who).filter((k) => k !== key)].slice(0, KEPT) }));
  } catch {
    // Private browsing: the search simply opens without them.
  }
}

// ---- What was typed goes to the new client's form without passing through the address bar. ----

export const PREFILL = "new-prospect";

export const leavePrefill = (text: string) => {
  try {
    sessionStorage.setItem(PREFILL, text);
  } catch {
    // The form opens empty.
  }
};

export function takePrefill(): string | null {
  try {
    const text = sessionStorage.getItem(PREFILL);
    sessionStorage.removeItem(PREFILL);
    return text;
  } catch {
    return null;
  }
}
