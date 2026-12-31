"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";

/** A password that can be read back before it is sent, which spares typing it twice. */
export function PasswordInput({ className, ...props }: Omit<React.ComponentProps<typeof Input>, "type">) {
  const [show, setShow] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const Icon = show ? EyeOff : Eye;
  return (
    <span className="block">
      <span className="relative block">
        <Input
          {...props}
          type={show ? "text" : "password"}
          onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
          onBlur={() => setCapsLock(false)}
          className={cn("pr-11", className)}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          aria-pressed={show}
          className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon aria-hidden className="size-4" strokeWidth={1.5} />
        </button>
      </span>
      {capsLock && <span role="status" className="mt-1 block text-[13px] text-muted-foreground">Verrouillage majuscules activé.</span>}
    </span>
  );
}
