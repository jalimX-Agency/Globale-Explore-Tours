import { cn } from "@/lib/utils";

type ChipTone = "neutral" | "info" | "money" | "warn" | "problem";

const TONES: Record<ChipTone, string> = {
  neutral: "bg-sunken text-muted-foreground",
  info: "bg-foreground/[0.07] text-foreground",
  money: "bg-[var(--color-status-success-soft)] text-[var(--color-status-success-text)]",
  warn: "bg-[var(--color-status-warning-soft)] text-[var(--color-status-warning-text)]",
  problem: "bg-[var(--color-status-danger-soft)] text-[var(--color-status-danger-text)]",
};

/** Small status pill. Tints are token + alpha so they stay consistent everywhere. */
export function Chip({ tone = "neutral", className, children }: { tone?: ChipTone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-5 items-center rounded-[2px] px-1.5 text-[10px] font-semibold tracking-[0.08em] whitespace-nowrap uppercase", TONES[tone], className)}>
      {children}
    </span>
  );
}
