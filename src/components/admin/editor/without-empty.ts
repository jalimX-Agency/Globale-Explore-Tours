// Rows the admin added and never filled would show as blank blocks on the public page.
const NOT_CONTENT = new Set(["section", "mapMarkerX", "mapMarkerY", "dayNumber"]);

export function withoutEmpty<T extends object>(items: T[]): T[] {
  return items.filter((item) =>
    Object.entries(item).some(
      ([key, value]) =>
        !NOT_CONTENT.has(key) && (Array.isArray(value) ? value.length > 0 : typeof value === "string" && value.trim() !== "")
    )
  );
}
