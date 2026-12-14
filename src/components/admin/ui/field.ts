// Shared look of every text-entry control (input, textarea, select trigger): paper-white box,
// 1px input line, 2-3px corners, ink border + red-ringed focus. One string so they never drift.
export const fieldBase =
  "w-full min-w-0 rounded-md border border-line-strong bg-card px-3 text-sm text-foreground outline-none transition-colors " +
  "placeholder:text-muted-foreground hover:border-foreground/60 " +
  "focus-visible:border-foreground focus-visible:ring-2 focus-visible:ring-brand-accent/40 " +
  "disabled:cursor-not-allowed disabled:bg-sunken disabled:text-muted-foreground " +
  "aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20"
