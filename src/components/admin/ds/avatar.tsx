import { cn } from "@/lib/utils";

/** Initials in an ink circle: makes a person findable at a glance without any photo. */
export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-xs font-semibold text-foreground", className)}>
      {initials || "?"}
    </span>
  );
}
