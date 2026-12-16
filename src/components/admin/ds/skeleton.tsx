import { cn } from "@/lib/utils";

// Placeholder shown by loading.tsx while a page's data loads: the shell (sidebar) is already on
// screen, so a click answers instantly instead of freezing until every query finishes.
export function Bone({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-md bg-sunken motion-reduce:animate-none", className)} />;
}

export function PageSkeleton({ kpis = 4, rows = 6 }: { kpis?: number; rows?: number }) {
  return (
    <div className="space-y-6" role="status" aria-busy="true" aria-label="Chargement">
      <div className="flex items-center justify-between">
        <Bone className="h-8 w-56" />
        <Bone className="h-9 w-36" />
      </div>
      {kpis > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: kpis }).map((_, i) => (
            <div key={i} className="rounded-xl border border-line bg-card p-4">
              <Bone className="h-3 w-24" />
              <Bone className="mt-3 h-8 w-16" />
            </div>
          ))}
        </div>
      )}
      <div className="rounded-xl border border-line bg-card p-4">
        <Bone className="h-3 w-32" />
        <div className="mt-4 space-y-3">
          {Array.from({ length: rows }).map((_, i) => (
            <Bone key={i} className="h-9 w-full" />
          ))}
        </div>
      </div>
      <span className="sr-only">Chargement…</span>
    </div>
  );
}
