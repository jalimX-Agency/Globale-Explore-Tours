import { SOURCES, type FilterQuery } from "@/lib/crm-types";

export const FILTERS = [
  { key: "destination", label: "Destination" },
  { key: "tag", label: "Étiquette" },
  { key: "country", label: "Pays" },
  { key: "source", label: "Venu par" },
] as const;

export type FilterKey = (typeof FILTERS)[number]["key"];
export type Filters = Partial<Record<FilterKey, string>>;

export const said = (key: FilterKey, value: string) => (key === "source" ? (SOURCES.find((s) => s.value === value)?.label ?? value) : value);

/** The same tab and the same filters, whatever order they were written in. */
export const sameQuery = (a: FilterQuery, b: FilterQuery) => a.filter === b.filter && FILTERS.every(({ key }) => (a[key] ?? "") === (b[key] ?? ""));

export const pick = (from: Partial<Record<string, string>>): Filters => Object.fromEntries(FILTERS.flatMap(({ key }) => (from[key] ? [[key, from[key]]] : [])));
