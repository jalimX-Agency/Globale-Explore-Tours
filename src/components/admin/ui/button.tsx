import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// Admin button. Mirrors the public site's buttons: small uppercase label, wide tracking, 2-3px
// corners. `accent` is the logo red — at most ONE per view (the page's main call to action);
// `default` is ink; everything else is quieter.
const variants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md border border-transparent text-[11.5px] leading-none font-semibold tracking-[0.1em] whitespace-nowrap uppercase transition-colors outline-none select-none " +
    "focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
    "disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-foreground/80",
        accent: "bg-brand-accent text-white hover:bg-brand-accent-dark",
        outline: "border-foreground/70 bg-transparent text-foreground hover:bg-foreground hover:text-background aria-expanded:bg-foreground aria-expanded:text-background",
        secondary: "border-line bg-sunken text-foreground hover:border-line-strong",
        ghost: "text-foreground/80 hover:bg-sunken hover:text-foreground aria-expanded:bg-sunken",
        destructive: "border-destructive/60 bg-transparent text-destructive hover:bg-destructive hover:text-white",
        link: "px-0 normal-case tracking-normal text-[13px] font-medium text-foreground underline underline-offset-4 hover:text-brand-accent-dark",
      },
      size: {
        default: "h-9 px-4",
        xs: "h-6 gap-1 px-2 text-[10px] [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 px-3 text-[11px] [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 px-6",
        icon: "size-9",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

// Always merged through cn(): this is also used directly on <Link>/<a>, where plain concatenation
// let the base `border-transparent` beat the outline border (conflicts need tailwind-merge).
function buttonVariants(props?: Parameters<typeof variants>[0]) {
  return cn(variants(props))
}

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return <ButtonPrimitive data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { Button, buttonVariants }
