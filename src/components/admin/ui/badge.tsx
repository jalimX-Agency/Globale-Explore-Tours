import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// A tag, not a pill: rectangular, 1-2px corners, small uppercase tracked text (the same voice as
// the buttons). Status colours come from the system's status tokens, never ad-hoc hues.
const badgeVariants = cva(
  "inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 rounded-[2px] border border-transparent px-1.5 text-[10px] leading-none font-semibold tracking-[0.08em] whitespace-nowrap uppercase [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-foreground text-background",
        secondary: "bg-sunken text-foreground/80",
        outline: "border-line-strong text-foreground/80",
        success: "bg-[var(--color-status-success-soft)] text-[var(--color-status-success-text)]",
        warning: "bg-[var(--color-status-warning-soft)] text-[var(--color-status-warning-text)]",
        destructive: "bg-[var(--color-status-danger-soft)] text-[var(--color-status-danger-text)]",
        accent: "bg-[var(--color-brand-tint-light)] text-[var(--color-text-accent)]",
        ghost: "text-muted-foreground",
        link: "text-foreground underline underline-offset-4",
      },
    },
    defaultVariants: { variant: "default" },
  }
)

function Badge({ className, variant = "default", render, ...props }: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">({ className: cn(badgeVariants({ variant }), className) }, props),
    render,
    state: { slot: "badge", variant },
  })
}

export { Badge, badgeVariants }
