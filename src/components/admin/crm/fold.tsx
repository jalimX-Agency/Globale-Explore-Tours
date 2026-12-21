import { cn } from "@/lib/utils";

/** Content that folds away in place: hidden, it takes no room and cannot be tabbed into. */
export function Fold({ open, id, children }: { open: boolean; id?: string; children: React.ReactNode }) {
  return (
    <div
      id={id}
      inert={!open}
      aria-hidden={!open}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      {/* clip, not hidden: hidden would stop the phone save bar from sticking */}
      <div className="min-h-0 overflow-clip">
        <div className="-m-1 p-1">{children}</div>
      </div>
    </div>
  );
}
