"use client";

import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/admin/ui/button";

// Submit button for server-action forms: shows that the click was taken while the CRM answers.
export function SubmitButton({ children, ...props }: React.ComponentProps<typeof Button>) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" {...props} disabled={pending || props.disabled}>
      {pending && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />}
      {children}
    </Button>
  );
}
