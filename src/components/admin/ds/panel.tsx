import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A titled white panel: the standard container for a list, chart or form block. */
export function Panel({
  title,
  action,
  children,
  className,
  tour,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Name of this part in the page's guided visit. */
  tour?: string;
}) {
  return (
    <section data-tour={tour} className={cn("rounded-xl border border-line bg-card p-4", className)}>
      {(title || action) && (
        <header className="mb-3 flex items-center justify-between gap-3 border-b border-line pb-2.5">
          {title && <h2 className="eyebrow !text-foreground">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
