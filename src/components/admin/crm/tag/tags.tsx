import { cn } from "@/lib/utils";

/** The team's own words on a record. Outlined and in lower case, so they never read as a status. */
export function Tags({ tags, className }: { tags: string[] | undefined; className?: string }) {
  if (!tags?.length) return null;
  return (
    <span className={cn("flex min-w-0 flex-wrap gap-1", className)}>
      {tags.map((t) => <span key={t} className="max-w-full truncate rounded-full border border-line-strong px-2 text-xs leading-5">{t}</span>)}
    </span>
  );
}
