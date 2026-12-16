import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { cn } from "@/lib/utils"
import { fieldBase } from "./field"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(fieldBase, "h-9 file:mr-3 file:border-0 file:bg-transparent file:text-xs file:font-semibold file:uppercase file:tracking-wider", className)}
      {...props}
    />
  )
}

export { Input }
