import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "info" | "money" | "warn" | "problem";

const TONE_VALUE: Record<Tone, string> = {
  neutral: "text-foreground",
  info: "text-foreground",
  money: "text-money",
  warn: "text-foreground",
  problem: "text-destructive",
};

/** One headline number. Quiet by default; `problem` rings the tile so the eye lands on it. */
export function Kpi({
  label,
  value,
  hint,
  icon: Icon,
  tone = "neutral",
}: {
  label: string;
  value: string | number;
  /** One short baseline: "+3 ce mois", "objectif 25 000 €". */
  hint?: string;
  icon?: LucideIcon;
  tone?: Tone;
}) {
  return (
    <div
      className={cn(
        "rounded-md border border-line bg-card p-4",
        tone === "problem" && "border-destructive"
      )}
    >
      <div className="eyebrow flex items-center justify-between">
        <span>{label}</span>
        {Icon && <Icon className="size-4" strokeWidth={1.4} aria-hidden />}
      </div>
      <div className={cn("font-display mt-2 text-[32px] leading-none font-medium tabular-nums", TONE_VALUE[tone])}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}
